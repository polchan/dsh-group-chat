import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { apply } from '../index.js'
import { commitMessage } from '../delivery.js'

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-delivery-test-'))
  const old = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const path = join(home, 'group-chat', 'state.json')
  mkdirSync(join(home, 'group-chat'))
  const messages = Array.from({length: 120}, (_, i) => ({ id: `m${i}`, text: `历史记录${i}`, role: 'user' }))
  const members = [{ id: 'plain', name: '普通', model: 'model', provider: 'p', isLead: true }]
  writeFileSync(path, JSON.stringify({version: 1, groups: [{id: 'g', name: '测试', mode: 'all', members, messages}]}))
  const routes = new Map(), cleanups = [], calls = []
  const ctx = {
    logger: { info() {}, error() {}, warn() {} }, get(key) { return this[key] },
    webServer: { register({ path, handler }) { routes.set(path, handler); return () => routes.delete(path) } },
    effect(callback) { cleanups.push(callback()) },
    on() { return () => {} },
    llm: { async *stream(args) { calls.push(args.model); yield {type: 'text-delta', text: '已收到'} } },
    agents: new Map(), sessions: new Map(),
  }
  const unload = () => { for (const callback of cleanups.splice(0).reverse()) callback?.() }
  t.after(() => {
    unload()
    if (old === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = old
    if (home.startsWith(join(tmpdir(), 'dsh-delivery-test-'))) rmSync(home, { recursive: true })
  })
  apply(ctx)
  function api(action, data = {}) {
    const bytes = Buffer.from(JSON.stringify({ action, groupId: 'g', scheduler: 1, ...data }))
    const at = bytes.indexOf(Buffer.from('测')) + 1
    const req = Readable.from([bytes.subarray(0, at), bytes.subarray(at)])
    req.method = 'POST'; req.headers = { 'content-type': 'application/json' }
    return new Promise(resolve => routes.get('/group-chat/api')(req, {
      on() {}, off() {}, writeHead() {}, end(body) { this.writableEnded = true; resolve(JSON.parse(body)) },
    }))
  }
  return { api, calls, disk: () => JSON.parse(readFileSync(path, 'utf8')), reload() { unload(); apply(ctx) } }
}

test('lost response: same request is acknowledged once, before and after a reload', async t => {
  const { api, calls, disk, reload } = fixture(t)
  const data = { text: '测试任务', requestId: 'unique-id' }
  assert.equal((await api('send', data)).ok, true)
  assert.equal(disk().groups[0].messages.at(-1).text, data.text)
  assert.equal((await api('send', data)).duplicate, true)
  assert.equal((await api('send', { ...data, requestId: 'next' })).code, 'GROUP_BUSY')
  await tick(); await tick(); reload()
  assert.equal((await api('send', data)).duplicate, true)
  assert.equal((await api('send', { ...data, text: '其他任务' })).ok, false)
  assert.deepEqual(calls, ['model'])
  assert.equal(disk().groups[0].messages.filter(m => m.requestId === data.requestId).length, 1)
})

test('removed or partially missing mentions fail closed without truncating history', async t => {
  const { api, calls, disk } = fixture(t)
  for (const mentions of [['missing'], ['plain', 'missing']]) {
    const response = await api('send', { text: '测试', mentions, editMessageId: 'm0' })
    assert.equal(response.ok, false)
  }
  assert.equal(disk().groups[0].messages.length, 120)
  assert.equal(calls.length, 0)
})

test('replace history and attachments in one commit; late duplicate cannot truncate again', async t => {
  const { api, disk } = fixture(t)
  const request = { requestId: 'edited', text: '已编辑', editMessageId: 'm95', editTailId: 'm119', attachments: [{ id: 'file', name: '稿件', path: 'test.txt' }] }
  assert.equal((await api('send', request)).ok, true)
  const messages = disk().groups[0].messages
  assert.equal(messages.length, 96)
  assert.equal(messages.at(-1).attachments[0].id, 'file')
  await tick(); await tick()
  assert.equal((await api('send', request)).duplicate, true)
  assert.equal((await api('state')).state.groups[0].messageCount, 97)
})

test('failed commit restores messages, schedule and receipt', () => {
  const group = {messages: [{ id: '1' }], agentTurns: ['previous'], receipts: [], updatedAt: 'yesterday'}
  const before = structuredClone(group)
  assert.throws(() => commitMessage(group, {attachments: [], requestId: 'x', editIndex: 0}, [], () => { throw Error('full') }))
  assert.deepEqual(group, before)
})

test('history pages use monotonically ordered revisions; export always includes full history; import is isolated', async t => {
  const { api, disk } = fixture(t)
  const a = await api('state'), b = await api('state', {limits: {g: 110}})
  assert.equal(a.state.groups[0].messages.length, 100)
  assert.equal(b.state.groups[0].messages[0].id, 'm10')
  assert.ok(b.state.revision > a.state.revision)
  assert.equal(a.state.groups[0].messageCount, 120)
  const { archive } = await api('export')
  assert.equal(archive.groups[0].messages.length, 120)
  assert.equal((await api('backup')).ok, true)
  archive.groups[0].members[0].sessionId = 'foreign'
  archive.groups[0].autoApprove = true
  assert.equal((await api('import', {archive})).ok, true)
  const [original, copy] = disk().groups
  assert.equal(original.messages.length, 120)
  assert.notEqual(copy.id, original.id)
  assert.equal(copy.members[0].sessionId, '')
  assert.equal(copy.autoApprove, false)
  assert.equal((await api('import', {archive: {groups: null}})).ok, false)
  assert.equal(disk().groups.length, 2)
})

test('Host and panel use identical mention parsing rules', () => {
  const parser = file => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r/g,'')
    .match(/^( *)function parseMentions\(text, members\) \{[\s\S]*?^\1\}/m)[0].split('\n').map(line => line.trim()).join('\n')
  assert.equal(parser('../index.js'), parser('../client.js'))
})
