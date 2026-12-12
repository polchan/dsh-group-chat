import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import { apply, planAgentTurns, restoreSchedule } from '../index.js'

const members = [
  { id: 'a', name: '小深', isAgent: true, provider: 'p', model: 'flash', replyRounds: 2, isLead: true },
  { id: 'b', name: '小析', isAgent: true, provider: 'p', model: 'astra', replyRounds: 1 },
]

// Exercise the actual Host routes, persistence and session event listeners without a panel or real model.
function fixture(t, roster = members) {
  const old = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'group-chat-test-'))
  process.env.DSH_HOME = home
  const path = join(home, 'group-chat', 'state.json')
  const agents = new Map(), listeners = new Map(), routes = new Map(), cleanups = [], sent = []
  agents.turnBoundaryOf = session => session.boundary
  const workspace = { id: 'workspace', async attachSession() {} }
  const ctx = {
    logger: console, get(key) { return this[key] },
    webServer: { register({ path, handler }) { routes.set(path, handler); return () => routes.delete(path) } },
    effect(callback) { cleanups.push(callback()) },
    on(key, callback) { listeners.set(key, callback); return () => listeners.delete(key) },
    llm: { async resolveCallConfig() {} }, agents, sessions: { get: id => agents.get(id)?.session },
    workspaceRegistry: { create: async () => workspace, async archiveSession() {} },
    sessionController: {
      async create({ workspaceId }) {
        assert.equal(workspaceId, workspace.id)
        const id = 's' + agents.size
        agents.set(id, {
          id, session: { id, header: {} }, status: 'idle',
          model: { select(route) { this.route = route }, current() { return this.route } },
          followup(message) {
            this.status = 'running'
            sent.push({ id, model: this.model.route.model, message })
            this.session.boundary = { lastTurn: sent.length, openTurnStartSeq: sent.length }
            listeners.get('session/event')(this.session, { type: 'turn/start', data: { turn: sent.length } })
            listeners.get('session/event')(this.session, { type: 'user/message', data: message })
          },
          cancel() { this.status = 'idle' },
        })
        return { sessionId: id }
      },
      async resolveAgent(id) { return { agent: agents.get(id) } },
    },
  }
  function unload() { for (const cleanup of cleanups.splice(0).reverse()) cleanup?.() }
  t.after(() => {
    unload()
    if (old === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = old
    if (home.startsWith(join(tmpdir(), 'group-chat-test-'))) rmSync(home, { recursive: true })
  })
  mkdirSync(join(home, 'group-chat'))
  writeFileSync(path, JSON.stringify({ version: 1, groups: [{ id: 'g', name: '网页搭建', mode: 'all', workspace: home, members: roster, messages: [] }] }))
  apply(ctx)
  function api(action, extra = {}) {
    const req = Readable.from([JSON.stringify({ action, groupId: 'g', scheduler: 1, text: '任务', ...extra })])
    req.method = 'POST'; req.headers = { 'content-type': 'application/json' }
    return new Promise(resolve => routes.get('/group-chat/api')(req, {
      on() {}, off() {}, writeHead() {}, end(body) { this.writableEnded = true; resolve(JSON.parse(body)) },
    }))
  }
  async function end(kind = 'completed', turn = sent.length) {
    const agent = agents.get(sent.at(-1).id)
    if (turn === sent.length && kind === 'completed') {
      listeners.get('session/event')(agent.session, { type: 'assistant/message', data: {
        message: { content: [{ type: 'text', text: '已完成' }] },
      } })
    }
    if (turn === sent.length) agent.status = 'idle'
    listeners.get('session/event')(agent.session, { type: 'turn/end', data: { turn, reason: { kind } } })
    await tick()
  }
  return { api, ctx, sent, end, listeners, reload() { unload(); apply(ctx) }, disk: () => JSON.parse(readFileSync(path, 'utf8')).groups[0] }
}

test('round robin excludes ordinary bots and bounds each member', () => {
  assert.deepEqual(planAgentTurns([...members, { id: 'bot' }]).map(x => x.memberId), ['a', 'b', 'a'])
})

test('no panel: reload during A, ignore stale event, then B and A2, no duplicate dispatch', async t => {
  const { api, sent, reload, disk, end } = fixture(t)
  assert.equal((await api('send')).ok, true)
  await tick()
  assert.equal(sent.length, 1)
  assert.deepEqual(disk().agentTurns.map(x => x.status), ['running', 'waiting', 'waiting'])
  await end('done', 99)
  assert.equal(sent.length, 1)
  reload(); await tick()
  await end('done', 99)
  assert.equal(sent.length, 1)
  assert.equal((await api('send')).ok, false)
  await end('error'); await end(); await end()
  assert.deepEqual(sent.map(x => x.model), ['flash', 'astra', 'flash'])
  assert.deepEqual(sent.map(x => x.id), ['s0', 's1', 's0'])
  assert.equal(disk().members[1].sessionId, 's1')
  assert.deepEqual(disk().agentTurns.map(x => x.status), ['error', 'done', 'done'])
  assert.equal((await api('state')).state.groups[0].running, false)
})

test('route rejection advances; single retry cannot replay a completed or stale turn', async t => {
  const { api, sent, ctx, disk, end } = fixture(t)
  ctx.llm.resolveCallConfig = async route => { if (route.model === 'astra') throw Error('route unavailable') }
  await api('send'); await tick(); await end(); await tick(); await end()
  const failed = disk().agentTurns[1]
  assert.equal(failed.detail, 'route unavailable')
  assert.deepEqual(sent.map(x => x.model), ['flash', 'flash'])
  ctx.llm.resolveCallConfig = async () => {}
  assert.equal((await api('retry-agent', { turnId: failed.id })).ok, true)
  await tick(); await end()
  assert.equal((await api('retry-agent', { turnId: failed.id })).ok, false)
  assert.deepEqual(sent.map(x => x.model), ['flash', 'flash', 'astra'])
})

test('stop while preparing invalidates the claim and survives reload', async t => {
  const { api, sent, ctx, disk, reload } = fixture(t)
  let resume
  ctx.llm.resolveCallConfig = () => new Promise(resolve => { resume = resolve })
  await api('send'); await api('stop'); resume(); await tick(); reload(); await tick()
  assert.equal(sent.length, 0)
  assert.ok(disk().agentTurns.every(item => item.status === 'stopped'))
})

test('explicit mention runs only B, stop cancels it; old clients are rejected before insertion', async t => {
  const { api, sent, ctx, disk } = fixture(t)
  assert.equal((await api('send', { scheduler: undefined })).ok, false)
  await api('send', { mentions: ['b'] }); await tick()
  assert.deepEqual(sent.map(x => x.model), ['astra'])
  await api('stop'); await tick()
  assert.equal(ctx.agents.get('s0').status, 'idle')
  assert.equal(disk().agentTurns[0].status, 'stopped')
  assert.equal(disk().messages.filter(m => m.role === 'user').length, 1)
})

test('uncertain submissions are not replayed; unsubmitted preparations resume', () => {
  const group = { members, messages: [], agentTurns: planAgentTurns(members) }
  group.agentTurns[0].status = 'running'; group.agentTurns[1].status = 'preparing'
  restoreSchedule(group, new Map())
  assert.deepEqual(group.agentTurns.map(x => x.status), ['error', 'waiting', 'waiting'])
})

test('ordinary bot @ cannot impersonate an Agent or launch tools on its behalf', async t => {
  const bot = { id: 'bot', name: '普通成员', provider: 'p', model: 'plain' }
  const { api, ctx, sent } = fixture(t, [...members, bot])
  const routes = []
  ctx.llm.stream = async function* (args) {
    routes.push(args.model)
    yield { type: 'text-delta', text: '@小析 请检查' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
  await api('send', { mentions: ['bot'] }); await tick(); await tick()
  assert.deepEqual(routes, ['plain'])
  assert.equal(sent.length, 0)
  const group = (await api('state')).state.groups[0]
  assert.equal(group.messages.at(-1).text, '@小析 请检查')
  assert.equal(group.running, false)
})

test('reload during preparation invalidates the old continuation, new Host dispatches once', async t => {
  const { api, ctx, sent, reload } = fixture(t)
  let resume
  ctx.llm.resolveCallConfig = () => new Promise(resolve => { resume = resolve })
  await api('send', { mentions: ['b'] })
  ctx.llm.resolveCallConfig = async () => {}
  reload(); resume(); await tick(); await tick()
  assert.deepEqual(sent.map(item => item.model), ['astra'])
})

test('stop during the first Agent cancels the entire schedule, not just the visible log', async t => {
  const { api, sent, disk, reload } = fixture(t)
  await api('send'); await tick(); await api('stop'); reload(); await tick()
  assert.equal(sent.length, 1)
  assert.deepEqual(disk().agentTurns.map(item => item.status), ['stopped', 'stopped', 'stopped'])
  assert.equal((await api('state')).state.groups[0].running, false)
})


test('cancellation errors preserve the busy guard until DSH confirms a stop', async t => {
  const { api, ctx, end, disk, reload } = fixture(t)
  await api('send'); await tick()
  const agent = ctx.agents.get('s0')
  agent.cancel = () => { throw Error('driver unavailable') }
  const failed = await api('stop')
  assert.equal(failed.ok, false)
  assert.match(failed.error, /driver unavailable/)
  assert.equal(disk().agentTurns[0].status, 'stop-failed')
  assert.equal((await api('clear')).ok, false)
  assert.equal((await api('send')).ok, false)
  agent.cancel = (_cause, options) => assert.equal(options.keepInbox, true)
  assert.equal((await api('stop')).stopping, true)
  reload(); await tick()
  const group = (await api('state')).state.groups[0]
  assert.equal(group.running, true)
  assert.deepEqual(group.agentTurns.map(item => item.status), ['stopping', 'stopped', 'stopped'])
  await end('aborted')
  assert.equal(disk().agentTurns[0].status, 'stopped')
  assert.equal((await api('state')).state.groups[0].running, false)
})

test('on reload a different turn in the same session cannot supply messages or be canceled', async t => {
  const { api, ctx, listeners, reload, disk } = fixture(t)
  await api('send', { mentions: ['b'] }); await tick()
  const agent = ctx.agents.get('s0')
  agent.session.boundary = { lastTurn: 45, openTurnStartSeq: 99 }
  reload(); await tick()
  assert.equal(disk().agentTurns[0].status, 'error')
  assert.equal((await api('state')).state.groups[0].agentPending.length, 0)
  listeners.get('session/event')(agent.session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'other' }] } } })
  await api('stop')
  assert.equal(agent.status, 'running')
  assert.equal(disk().messages.some(item => item.text === 'other'), false)
})

test('a queued prompt is removed by ID without canceling unrelated work', async t => {
  const { api, ctx, disk, end } = fixture(t)
  await api('send', { mentions: ['b'] }); await tick(); await end()
  const agent = ctx.agents.get('s0')
  const removed = []
  agent.followup = message => {
    agent.status = 'running'
    agent.inbox = { nextTurn: [message, { id: 'foreign' }], remove(id) { removed.push(id); return id === message.id } }
  }
  await api('send', { mentions: ['b'] }); await tick()
  const own = agent.inbox.nextTurn[0].id
  await api('stop')
  assert.deepEqual(removed, [own])
  assert.equal(agent.status, 'running')
  assert.equal(disk().agentTurns[0].status, 'stopped')
})

test('session creation completing after stop is archived once and cannot overwrite a newer binding', async t => {
  const { api, ctx, disk, sent } = fixture(t)
  const create = ctx.sessionController.create
  const archived = []
  let resume
  ctx.workspaceRegistry.archiveSession = async id => archived.push(id)
  ctx.sessionController.create = async req => {
    const result = await create(req)
    await new Promise(resolve => { resume = resolve })
    return result
  }
  await api('send', { mentions: ['b'] }); await tick(); await api('stop')
  ctx.sessionController.create = create
  await api('send', { mentions: ['b'] }); await tick(); resume(); await tick()
  assert.deepEqual(archived, ['s0'])
  assert.equal(disk().members[1].sessionId, 's1')
  assert.deepEqual(sent.map(item => item.id), ['s1'])
})

test('changing workspace detaches the old binding without deleting its session or history', async t => {
  const { api, ctx, sent, disk, end } = fixture(t)
  await api('send', { mentions: ['b'] }); await tick(); await end('error')
  const previous = disk()
  const update = await api('update', { group: { workspace: join(previous.workspace, 'other') } })
  assert.equal(update.state.groups[0].members[1].sessionId, '')
  assert.equal(update.state.groups[0].messages.length, previous.messages.length)
  assert.equal((await api('retry-agent', { turnId: previous.agentTurns[0].id })).ok, false)
  await api('send', { mentions: ['b'] }); await tick()
  assert.deepEqual(sent.map(item => item.id), ['s0', 's1'])
  assert.ok(ctx.agents.has('s0'))
})

test('limited results preserve their exact initial prompt privately for retry across reload', async t => {
  const { api, sent, disk, end, reload } = fixture(t)
  await api('send'); await tick(); await end('max-tokens'); await end(); await end()
  const first = disk().agentTurns[0]
  assert.equal(first.status, 'limited')
  assert.equal(disk().messages.find(item => item.id === first.id).status, 'limited')
  const group = (await api('state')).state.groups[0]
  assert.equal('prompt' in group.agentTurns[0], false)
  await api('update', { group: { name: 'renamed' } })
  reload(); await tick()
  assert.equal((await api('retry-agent', { turnId: first.id })).ok, true)
  await tick()
  assert.deepEqual(sent[3].message.content, sent[0].message.content)
  assert.notEqual(sent[3].message.source.rpcId, sent[0].message.source.rpcId)
  await end('unknown')
  assert.equal(disk().agentTurns[0].status, 'error')
})

test('unknown, mismatched and partial mentions never fall through to the default mode', async t => {
  const { api, sent, disk } = fixture(t)
  for (const [text, mentions] of [['@旧成员 请检查', []], ['@小析二号', ['b']], ['@小析 请检查', []], ['@小析 @未知', ['b']]]) {
    assert.equal((await api('send', { text, mentions })).ok, false)
  }
  assert.equal(sent.length, 0)
  assert.equal(disk().messages.length, 0)
  assert.equal((await api('send', { text: '请@小析 查看 a@example.org 和 `@示例`', mentions: ['b'] })).ok, true)
  await tick()
  assert.deepEqual(sent.map(s => s.model), ['astra'])
})

test('completed without text distinguishes tool activity; no automatic retry across reload', async t => {
  const { api, ctx, sent, listeners, disk, reload } = fixture(t)
  for (const status of ['silent', 'tools-only']) {
    await api('send', { mentions: ['b'] }); await tick()
    const agent = ctx.agents.get(sent.at(-1).id)
    if (status === 'tools-only') listeners.get('session/event')(agent.session, { type: 'tool/call', data: { name: 'read' } })
    agent.status = 'idle'
    listeners.get('session/event')(agent.session, { type: 'turn/end', data: { turn: sent.length, reason: {kind:'completed'} } })
    reload(); await tick()
    const group = (await api('state')).state.groups[0]
    assert.equal(group.taskSummary.items[0].status, status)
    assert.ok(group.taskSummary.endedAt)
    assert.equal(group.messages.at(-1).status, status)
    assert.equal((await api('retry-agent', {turnId:disk().agentTurns[0].id})).ok, false)
  }
  assert.equal(sent.length, 2)
})

test('long plugin log keeps early and latest records beyond 12k, including across reload', async t => {
  const { api, ctx, sent, listeners, disk, reload, end } = fixture(t)
  await api('send', { mentions: ['b'] }); await tick()
  const agent = ctx.agents.get(sent[0].id)
  const emit = i => listeners.get('session/event')(agent.session, { type:'tool/call', data:{name:'read',arguments:`record-${i} ${'a'.repeat(240)}`} })
  for (let i=0; i<70; i++) emit(i)
  reload(); await tick(); emit(71); await end()
  const log = disk().messages.find(m=>m.agentLog)
  assert.equal(log.text.length, 12000)
  assert.ok(log.fullLogAvailable && log.logTruncated)
  const result = await api('full-log', {messageId:log.id})
  assert.ok(result.text.startsWith('🔧 read record-0 '))
  assert.match(result.text, /record-71/)
  assert.ok(result.text.endsWith(log.text))
})

test('history conflict blocks stale edits; reset options retain original DSH sessions', async t => {
  const { api, end, disk, ctx } = fixture(t)
  const send = async data => {
    assert.equal((await api('send', { mentions: ['b'], ...data })).ok, true)
    await tick(); await end()
  }
  await send({text:'A'})
  const original = disk(), editMessageId = original.messages[0].id, editTailId = original.messages.at(-1).id
  await send({text:'B'})
  const before = disk()
  assert.equal((await api('send',{editMessageId,editTailId,resetSessions:true})).ok,false)
  assert.deepEqual(disk(),before)
  await send({text:'C',editMessageId,editTailId:before.messages.at(-1).id,resetSessions:true})
  assert.notEqual(disk().members[1].sessionId,original.members[1].sessionId)
  assert.ok(ctx.agents.has(original.members[1].sessionId))
  const count = disk().messages.length
  assert.equal((await api('reset-sessions')).ok,true)
  assert.equal(disk().messages.length,count)
  assert.equal(disk().members[1].sessionId,'')
  await send({text:'D'})
  assert.equal((await api('clear',{resetSessions:true})).ok,true)
  assert.equal(disk().messages.length,0)
  assert.equal(disk().members[1].sessionId,'')
})
