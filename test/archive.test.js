import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openArchive, decodeArchive } from '../archive.js'

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'dsh-archive-test-'))
  t.after(() => { if (base.startsWith(join(tmpdir(), 'dsh-archive-test-'))) rmSync(base, { recursive: true }) })
  const file = join(base, 'state.json')
  const dir = join(base, 'backups')
  const open = () => openArchive(file, group => group)
  return { file, dir, open }
}
function room(name = 'test') {
  return { id: 'g', name, members: [{ id: 'm' }], messages: [{ id: 'log', text: '内容', agentLog: true, status: 'running' }], agentTurns: [{ id: 'log', status: 'waiting' }] }
}

test('unreadable archive is locked, even on explicit save', t => {
  const { file, open } = fixture(t)
  for (const bytes of ['{bad', '{"version":1}', '{"version":2,"groups":[]}']) {
    writeFileSync(file, bytes)
    const store = open()
    assert.equal(store.readOnly, true)
    assert.throws(() => store.save(), /只读/)
    assert.equal(readFileSync(file, 'utf8'), bytes)
  }
})

test('valid backups rotate, manual backup persists, corrupt primary is preserved, recovery does not replay', t => {
  const { dir, file, open } = fixture(t)
  const store = open()
  store.state.groups.push(room())
  store.save()
  const manual = store.backup()
  for (let i = 1; i <= 8; i++) {
    store.state.groups[0].name = `version ${i}`
    store.save(true)
  }
  assert.equal(JSON.parse(readFileSync(manual)).groups[0].name, 'test')
  assert.equal(readdirSync(dir).filter(n => n.startsWith('auto-')).length, 5)
  writeFileSync(file, 'corrupt primary')
  const recovered = open()
  assert.equal(recovered.recovered, true)
  assert.equal(recovered.state.groups[0].name, 'version 7')
  assert.equal(recovered.state.groups[0].agentTurns[0].status, 'stopped')
  assert.equal(recovered.state.groups[0].messages[0].status, 'error')
  assert.equal(readFileSync(join(dir, readdirSync(dir).find(n => n.startsWith('damaged-'))), 'utf8'), 'corrupt primary')
  assert.deepEqual(open().state, recovered.state)
})

test('stale Host does not overwrite a newer writer', t => {
  const { open } = fixture(t)
  const first = open(), second = open()
  first.state.groups.push(room('first'))
  first.save()
  assert.throws(() => second.save(), /其他进程/)
  assert.equal(open().state.groups[0].name, 'first')
})

test('normalization cannot silently remove old messages', () => {
  assert.throws(() => decodeArchive({version: 1, groups: [room()]}, input => ({ ...input, messages: [] })), /校验/)
})

test('valid manual backup is used when the primary and newest auto copy are corrupt', t => {
  const { open, file, dir } = fixture(t)
  const store = open()
  store.state.groups.push(room('manual'))
  store.save()
  store.backup()
  writeFileSync(join(dir, 'auto-9999999999999-a.json'), '{')
  writeFileSync(file, '{')
  const restored = open()
  assert.equal(restored.state.groups[0].name, 'manual')
  assert.match(restored.warning, /manual-/)
})

test('rotation rechecks changed snapshots and never counts a broken copy toward five', t => {
  const { dir, open } = fixture(t)
  const store = open()
  store.state.groups.push(room())
  store.save()
  for (let i = 0; i < 5; ++i) store.save(true)
  const newest = readdirSync(dir).sort().at(-1)
  writeFileSync(join(dir, newest), '{')
  store.save(true)
  assert.equal(readdirSync(dir).filter(name => name !== newest).length, 5)
})
