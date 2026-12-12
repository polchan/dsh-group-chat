import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { setImmediate as tick } from 'node:timers/promises'

// Exercise the production closure without a browser, profile, network or React dependency.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('      if (loading) {', `      return { send, selectRoom, draft, setDraft, attachments, setAttachments, queued, uploadFiles,
        editUserMessage, editMessageId, runQueuedNow, group, applyPayload, loadOlder, refresh, error }
      if (loading) {`)
  .replace("      inject: ['slots'", "      GroupChatPanel, mergeSnapshot, reduceEvent, nearBottom, readJournal, isBusy, inject: ['slots'")

function setup() {
  const storage = new Map()
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  const window = { localStorage, sessionStorage: localStorage, addEventListener() {}, removeEventListener() {}, confirm: () => true }
  const hooks = []
  let cursor, effects, api
  const useState = init => {
    const i = cursor++
    if (!(i in hooks)) hooks[i] = typeof init === 'function' ? init() : init
    return [hooks[i], next => { hooks[i] = typeof next === 'function' ? next(hooks[i]) : next }]
  }
  const useEffect = (fn, deps) => {
    const i = cursor++
    if (deps && hooks[i] && deps.every((dep, n) => dep === hooks[i][n])) return
    hooks[i] = deps
    effects.push(fn)
  }
  const react = { useState, useEffect, useLayoutEffect: useEffect, useCallback: f => f, useMemo: f => f,
    useRef: value => useState(() => ({ current: value }))[0] }
  window.__ModuleLoader__ = { load: plugin => { api = plugin.factory(() => react) } }
  const groups = ['a', 'b'].map(id => ({ id, name: id, mode: 'all', members: [], messages: [] }))
  const calls = []
  const config = { send: () => ({ ok: true }), readOnly: false, revision: 0 }
  const fetch = async (path, options) => {
    if (path.endsWith('upload')) return { ok: true, json: () => config.upload() }
    const body = JSON.parse(options.body)
    calls.push(body)
    const payload = body.action === 'state'
      ? { ok: true, scheduler: 1, state: { groups: structuredClone(groups), revision: ++config.revision, readOnly: config.readOnly } }
      : await config.send(body)
    return { ok: payload.ok, json: () => payload }
  }
  runInNewContext(source, { window, fetch, crypto, console, setTimeout, clearTimeout })
  const render = () => {
    cursor = 0
    effects = []
    const panel = api.GroupChatPanel({ t: key => key })
    for (const effect of effects) effect()
    return panel
  }
  const flush = async () => {
    for (let i = 0; i < 4; i++) { render(); await tick() }
    return render()
  }
  return { ...api, window, storage, render, flush, groups, config, calls, sends: () => calls.filter(call => call.action === 'send') }
}

test('room drafts survive switches; pending uploads return to their source room', async () => {
  const app = setup()
  const panel = await app.flush()
  panel.setDraft('A')
  let finish
  app.config.upload = () => new Promise(resolve => { finish = resolve })
  const upload = panel.uploadFiles([{ name: 'pic', type: 'image/png', size: 1 }])
  panel.selectRoom('b')
  await tick()
  app.render().setDraft('B')
  finish({ attachment: { id: 'one' } })
  await upload
  assert.equal(app.render().attachments.length, 0)
  app.render().selectRoom('a')
  assert.equal(app.render().draft, 'A')
  assert.equal(app.readJournal('a').draft.attachments[0].id, 'one')
  assert.equal(app.readJournal('b').draft.text, 'B')
})

test('busy A does not block B; failed records retain the same request ID and wait for explicit retry', async () => {
  const app = setup()
  app.groups[0].running = true
  app.config.send = () => { throw new Error('offline') }
  const panel = await app.flush()
  panel.setDraft('first'); app.render().send(); app.render().selectRoom('b')
  app.render().setDraft('second'); app.render().send()
  const failed = await app.flush()
  assert.equal(app.sends().length, 1)
  assert.equal(app.sends()[0].groupId, 'b')
  assert.equal(failed.queued[0].phase, 'failed')
  assert.equal(app.readJournal('a').queue[0].phase, 'waiting')
  app.config.send = () => ({ ok: true })
  failed.runQueuedNow(failed.queued[0])
  await app.flush()
  assert.equal(app.sends().length, 2)
  assert.equal(app.sends()[0].requestId, app.sends()[1].requestId)
  assert.equal(app.readJournal('b').queue.length, 0)
})

test('editing keeps the original until final confirmation and submits one atomic send with attachments', async () => {
  const app = setup()
  const original = { id: 'original', role: 'user', text: 'draft', attachments: [{ id: 'file' }] }
  app.groups[0].messages.push(original)
  const panel = await app.flush()
  panel.editUserMessage(original)
  assert.equal(app.render().editMessageId, 'original')
  assert.equal(app.render().attachments[0].id, 'file')
  app.window.confirm = () => false
  app.render().send()
  assert.equal(app.calls.some(call => ['truncate', 'send'].includes(call.action)), false)
  app.window.confirm = () => true
  app.render().setDraft('replacement'); app.render().send(); await app.flush()
  assert.equal(app.sends()[0].editMessageId, 'original')
  assert.equal(app.sends()[0].attachments[0].id, 'file')
  assert.equal(app.sends()[0].text, 'replacement')
})

test('newer deltas survive delayed snapshots and duplicate revisions are ignored', async () => {
  const app = setup()
  app.groups[0].running = true
  await app.flush()
  const snapshot = revision => ({ state: { revision, groups: structuredClone(app.groups) } })
  const base = snapshot(7)
  assert.equal(app.mergeSnapshot(base, snapshot(6)), base)
  const started = app.reduceEvent(base, { revision: 8, type: 'turn-start', messageId: 'live', groupId: 'a' })
  const event = { revision: 9, type: 'delta', messageId: 'live', groupId: 'a', text: 'part' }
  const live = app.reduceEvent(started, event)
  assert.equal(app.reduceEvent(live, event), live)
  assert.equal(app.mergeSnapshot(live, snapshot(10)).state.groups[0].messages[0].text, 'part')
  app.groups[0].running = false
  assert.equal(app.mergeSnapshot(live, snapshot(11)).state.groups[0].messages.length, 0)
})

test('short snapshots preserve paged history; truncation and clearing remove obsolete rows', () => {
  const app = setup()
  const snapshot = (revision, count, limit) => ({ state: { revision, groups: [{ id: 'a', messageCount: count,
    messages: Array.from({ length: count }, (_, id) => ({ id: String(id) })).slice(-limit) }] } })
  const data = app.mergeSnapshot(snapshot(1, 250, 200), snapshot(2, 252, 100))
  assert.equal(data.state.groups[0].messages.length, 202)
  assert.equal(app.mergeSnapshot(data, snapshot(3, 80, 100)).state.groups[0].messages.length, 80)
  assert.equal(app.mergeSnapshot(data, snapshot(4, 0, 100)).state.groups[0].messages.length, 0)
  assert.equal(app.nearBottom({ scrollTop: 300, scrollHeight: 1000, clientHeight: 200 }), false)
})

test('read-only, uncertain and stop-failed records block automatic dispatch', async () => {
  const app = setup()
  app.config.readOnly = true
  app.storage.set('group-chat-room:a', JSON.stringify({ draft: { text: '', attachments: [] }, queue: [{ requestId: 'id', groupId: 'a', text: 'message', phase: 'waiting' }] }))
  const panel = await app.flush()
  assert.equal(app.sends().length, 0)
  app.config.readOnly = false
  app.groups[0].agentTurns = [{ status: 'stop-failed' }]
  await panel.refresh(); await app.flush()
  assert.equal(app.sends().length, 0)
  const restored = setup()
  restored.storage.set('group-chat-room:a', JSON.stringify({ draft: { text: '', attachments: [] }, queue: [{ requestId: 'id', groupId: 'a', text: 'message', phase: 'sending' }] }))
  await restored.flush()
  assert.equal(restored.sends().length, 0)
  restored.groups[0].messages.push({ role: 'user', requestId: 'id' })
  await restored.render().refresh(); await restored.flush()
  assert.equal(restored.readJournal('a').queue.length, 0)
})

test('older page is requested for just the selected room and late action snapshots cannot roll back revisions', async () => {
  const app = setup()
  app.groups[0].messageCount = 400
  app.groups[0].messages = Array.from({ length: 100 }, (_, i) => ({ id: String(300 + i), role: 'user' }))
  const panel = await app.flush()
  await panel.loadOlder()
  assert.equal(app.calls.at(-1).limits.a, 200)
  assert.equal(app.calls.at(-1).limits.b, undefined)
  assert.equal(panel.applyPayload({ state: { groups: [], revision: 1 } }), false)
  assert.equal(app.render().group.id, 'a')
})

test('busy conflict keeps the original head queued until Host says idle', async () => {
  const app = setup()
  const panel = await app.flush()
  app.config.send = () => {
    app.groups[0].running = true
    return { ok: false, code: 'GROUP_BUSY', error: 'busy' }
  }
  panel.setDraft('message'); app.render().send()
  const waiting = await app.flush()
  assert.equal(waiting.queued[0].phase, 'waiting')
  assert.equal(app.sends().length, 1)
  app.config.send = () => ({ ok: true })
  app.groups[0].running = false
  await waiting.refresh(); await app.flush()
  assert.equal(app.sends().length, 2)
  assert.equal(app.sends()[1].requestId, app.sends()[0].requestId)
})

test('failed local write does not remove draft or issue a network request', async () => {
  const app = setup()
  const panel = await app.flush()
  panel.setDraft('keep me')
  app.window.localStorage.setItem = () => { throw new Error('full') }
  app.render().send(); await app.flush()
  assert.equal(app.render().draft, 'keep me')
  assert.equal(app.sends().length, 0)
})
