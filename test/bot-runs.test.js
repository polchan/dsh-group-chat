import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { apply } from '../index.js'
import { enqueueBot, finishBotItem, recoverBotRun, startBotRun, taskSummary } from '../bot-runs.js'

const a = { id: 'a', name: '甲', provider: 'p', model: 'A', isLead: true }
const b = { id: 'b', name: '乙', provider: 'p', model: 'B' }
const agent = { id: 'c', name: '丙', isAgent: true }

test('bot ledger preserves configured order, extra mentions and individual round numbering', () => {
  assert.equal(startBotRun([agent]), undefined)
  const run = startBotRun([{ ...a, replyRounds: 2 }, b, agent])
  enqueueBot(run, b)
  enqueueBot(run, agent)
  assert.deepEqual(run.items.map(i => [i.name, i.round]), [['甲', 1], ['乙', 1], ['甲', 2], ['乙', 2]])
})

test('recovery marks only unfinished bot turns, writes one notice and leaves Agent history alone', () => {
  const group = { messages: [{ id: 'old', text: '原有消息' }], botRun: startBotRun([{ ...a, replyRounds: 2 }, b]), agentTurns: [{ status: 'running' }] }
  finishBotItem(group.botRun.items[0], 'done')
  group.botRun.items[1].status = 'running'
  assert.equal(recoverBotRun(group), true)
  assert.equal(recoverBotRun(group), false)
  assert.deepEqual(group.botRun.items.map(i => i.status), ['done', 'interrupted', 'interrupted'])
  assert.match(group.botRun.items[1].detail, /可能已调用工具/)
  assert.match(group.botRun.items[2].detail, /未开始/)
  assert.equal(group.messages.length, 2)
  assert.equal(group.messages[0].text, '原有消息')
  assert.match(group.messages[1].text, /未自动重放/)
  assert.equal(group.agentTurns[0].status, 'running')
})

test('summary tracks the final mixed participant, hides private prompt and keeps completion time stable', () => {
  assert.equal(taskSummary({}), undefined)
  const group = { members: [a, agent], taskStartedAt: '2026-01-01T00:00:00.000Z', botRun: startBotRun([a]),
    agentTurns: [{ memberId: 'c', status: 'stop-failed', round: 1, prompt: 'not public' }] }
  finishBotItem(group.botRun.items[0], 'error', '模型不可用', '2026-01-01T00:00:01.000Z')
  assert.equal(taskSummary(group).endedAt, undefined)
  const endedAt = '2026-01-01T00:00:02.000Z'
  Object.assign(group.agentTurns[0], { status: 'stopped', endedAt })
  group.updatedAt = '2026-01-02T00:00:00.000Z'
  assert.deepEqual(taskSummary(group), { startedAt: group.taskStartedAt, endedAt, items: [
    { name: '丙', kind: 'agent', status: 'stopped', round: 1, detail: '' },
    { name: '甲', kind: 'bot', status: 'error', round: 1, detail: '模型不可用' },
  ] })
})

// A real Host, temporary archive and gated in-memory model. No provider, workspace or live session.
function fixture(t) {
  const old = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'gc-bots-test-'))
  const file = join(home, 'group-chat', 'state.json')
  mkdirSync(join(home, 'group-chat'))
  writeFileSync(file, JSON.stringify({ version: 1, groups: [{ id: 'g', name: '模拟群', members: [a, b], mode: 'lead', messages: [] }] }))
  const calls = [], effects = [], routes = new Map()
  let release
  const gate = new Promise(resolve => { release = resolve })
  const ctx = {
    logger: { warn() {}, error() {}, info() {} }, get(key) { return this[key] }, agents: new Map(), sessions: new Map(),
    effect(callback) { effects.push(callback()) }, on() { return () => {} },
    webServer: { register({ path, handler }) { routes.set(path, handler); return () => routes.delete(path) } },
    llm: { async *stream({ model }) {
      calls.push(model)
      if (model === 'B') await gate
      yield { type: 'text-delta', text: model === 'A' ? '@乙 请补充' : '已补充' }
    } },
  }
  function unload() { for (const cb of effects.splice(0).reverse()) cb?.() }
  t.after(() => {
    unload(); release()
    if (old === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = old
    if (home.startsWith(join(tmpdir(), 'gc-bots-test-'))) rmSync(home, { recursive: true })
  })
  process.env.DSH_HOME = home
  apply(ctx)
  const send = () => new Promise(resolve => {
    const req = Readable.from([JSON.stringify({ action: 'send', groupId: 'g', requestId: 'probe', scheduler: 1, text: '测试' })])
    req.method = 'POST'; req.headers = { 'content-type': 'application/json' }
    routes.get('/group-chat/api')(req, { on() {}, off() {}, writeHead() {}, end(body) { this.writableEnded = true; resolve(JSON.parse(body)) } })
  })
  return { send, calls, release, reload() { unload(); apply(ctx) }, disk() { return JSON.parse(readFileSync(file)).groups[0] } }
}

test('reload during a follow-up keeps earlier reply, records interruption once, ignores late reply and duplicate send', async t => {
  const f = fixture(t)
  assert.equal((await f.send()).ok, true)
  await tick()
  assert.deepEqual(f.calls, ['A', 'B'])
  assert.deepEqual(f.disk().botRun.items.map(i => i.status), ['done', 'running'])
  f.reload(); f.release(); await tick()
  assert.deepEqual(f.disk().botRun.items.map(i => i.status), ['done', 'interrupted'])
  f.reload(); await tick()
  assert.equal((await f.send()).duplicate, true)
  assert.deepEqual(f.calls, ['A', 'B'])
  assert.deepEqual(f.disk().messages.map(m => m.role), ['user', 'bot', 'system'])
  assert.ok(taskSummary(f.disk()).endedAt)
})
