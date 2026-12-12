import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanGroupInput, restoreInterruptedAgentLogs, attachAgentToWorkspace, attachBoundAgentSessions } from '../index.js'

/** Minimal valid room used by the pure-function tests. */
function room(overrides = {}) {
  return {
    id: 'group-1',
    name: 'test room',
    mode: 'lead',
    workspace: 'D:\\work',
    toolsEnabled: true,
    allowShell: false,
    botMentions: true,
    autoApprove: false,
    maxBotTurns: 3,
    messages: [],
    members: [{
      id: 'member-1',
      name: 'Bot',
      emoji: '🤖',
      color: '#000000',
      provider: 'provider',
      model: 'model',
      persona: '',
      isLead: true,
      isAgent: true,
      replyRounds: 1,
      sessionId: 'session-1',
    }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('restore reattaches a running log when the DSH agent is still running', () => {
  const state = {
    groups: [room({
      messages: [{ id: 'log-1', agentLog: true, status: 'running', stream: 'partial', text: '', memberId: 'member-1' }],
    })],
  }
  const pending = new Map()
  const result = restoreInterruptedAgentLogs(state, pending, () => ({ status: 'running' }))
  assert.deepEqual(result, { changed: false, restored: 1 })
  assert.equal(state.groups[0].messages[0].status, 'running')
  assert.equal(pending.get('session-1').logId, 'log-1')
  assert.equal(pending.get('session-1').restored, true)
})

test('restore closes a running log and keeps the sessionId when the agent is idle', () => {
  const state = {
    groups: [room({
      messages: [{ id: 'log-1', agentLog: true, status: 'running', stream: 'partial', text: '', memberId: 'member-1' }],
    })],
  }
  const pending = new Map()
  const result = restoreInterruptedAgentLogs(state, pending, () => ({ status: 'idle' }))
  assert.deepEqual(result, { changed: true, restored: 0 })
  assert.equal(state.groups[0].messages[0].status, 'error')
  assert.equal(state.groups[0].messages[0].stream, '')
  assert.match(state.groups[0].messages[0].text, /执行中断（插件重载/)
  assert.equal(state.groups[0].members[0].sessionId, 'session-1')
  assert.equal(pending.size, 0)
})

test('restore closes a log when no live agent can be found', () => {
  const state = {
    groups: [room({
      messages: [{ id: 'log-1', agentLog: true, status: 'running', stream: '', text: 'before', memberId: 'member-1' }],
    })],
  }
  const result = restoreInterruptedAgentLogs(state, new Map(), () => undefined)
  assert.equal(result.changed, true)
  assert.equal(state.groups[0].messages[0].status, 'error')
  assert.match(state.groups[0].messages[0].text, /before\n⚠ 执行中断/)
})

test('an explicitly empty workspace clears a stored group workspace', () => {
  const previous = room()
  const updated = cleanGroupInput({ ...previous, workspace: '   ' }, previous)
  assert.equal(updated.workspace, '')
})

test('an omitted workspace keeps the stored group workspace', () => {
  const previous = room()
  const { workspace, ...withoutWorkspace } = previous
  assert.equal(typeof workspace, 'string')
  const updated = cleanGroupInput({ ...withoutWorkspace, name: 'renamed' }, previous)
  assert.equal(updated.workspace, 'D:\\work')
})

test('attach registers the group workspace and attaches the session', async () => {
  const calls = []
  const ctx = {
    get: name => name === 'workspaceRegistry'
      ? {
        create: async path => {
          calls.push(['create', path])
          return { id: 'workspace-1', attachSession: async sessionId => calls.push(['attach', sessionId]) }
        },
      }
      : undefined,
  }
  const result = await attachAgentToWorkspace(ctx, { workspace: 'D:\\work' }, 'session-1')
  assert.deepEqual(result, { attached: true, workspaceId: 'workspace-1' })
  assert.deepEqual(calls, [['create', 'D:\\work'], ['attach', 'session-1']])
})

test('attach is a no-op for a room without a workspace', async () => {
  let called = false
  const ctx = { get: () => { called = true; return undefined } }
  const result = await attachAgentToWorkspace(ctx, { workspace: '' }, 'session-1')
  assert.deepEqual(result, { attached: false })
  assert.equal(called, false)
})

test('startup migration attaches bound sessions but skips subagent sessions', async () => {
  const calls = []
  const ctx = {
    get: name => name === 'workspaceRegistry'
      ? {
        create: async path => ({
          id: 'workspace-1',
          attachSession: async sessionId => calls.push([path, sessionId]),
        }),
      }
      : undefined,
    sessions: {
      get: sessionId => sessionId === 'session-sub'
        ? { header: { origin: 'subagent' } }
        : { header: {} },
    },
    logger: { warn: () => {} },
  }
  const state = {
    groups: [{
      workspace: 'D:\\work',
      members: [
        { isAgent: true, sessionId: 'session-1' },
        { isAgent: true, sessionId: 'session-sub' },
        { isAgent: false, sessionId: 'session-normal' },
      ],
    }],
  }
  const count = await attachBoundAgentSessions(ctx, state)
  assert.equal(count, 1)
  assert.deepEqual(calls, [['D:\\work', 'session-1']])
})
