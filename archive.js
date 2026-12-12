import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 80 && value.trim() === value
function identified(rows) {
  return Array.isArray(rows) && rows.every(row => validId(row?.id)) && new Set(rows.map(row => row.id)).size === rows.length
}

// Normalization must not silently discard a room, member, message or unsubmitted turn.
export function decodeArchive(raw, normalizeGroup) {
  if (raw?.version !== 1 || !identified(raw.groups)) throw new Error('不支持的存档格式或群 ID 重复。')
  const groups = raw.groups.map(input => {
    if (!identified(input.members) || !identified(input.messages) || input.messages.some(m => typeof m.text !== 'string')) {
      throw new Error('成员或消息记录不完整。')
    }
    const group = normalizeGroup(input)
    if (!group || group.members.length !== input.members.length || group.messages.length !== input.messages.length ||
        (input.agentTurns !== undefined && (!identified(input.agentTurns) || group.agentTurns.length !== input.agentTurns.length))) {
      throw new Error('群聊记录校验失败，未覆盖原文件。')
    }
    return group
  })
  return { version: 1, groups }
}

function stamp(file) {
  const stat = statSync(file, { throwIfNoEntry: false, bigint: true })
  return stat ? `${stat.ino}/${stat.size}/${stat.mtimeNs}` : null
}

function atomic(file, bytes) {
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    writeFileSync(tmp, bytes, { flag: 'wx', flush: true })
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
}

/** Store ownership is scoped to one Host activation. Never replace a file changed by another writer. */
export function openArchive(file, normalizeGroup) {
  const dir = join(dirname(file), 'backups')
  const empty = () => ({ version: 1, groups: [] })
  const decode = bytes => decodeArchive(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')), normalizeGroup)
  let expected, lastBackup = 0, warning = '', locked = false, recovered = false
  function backups(includeManual = false) {
    try {
      return readdirSync(dir).filter(name => /^(auto|manual)-\d{13}-[a-f0-9-]+\.json$/.test(name) &&
        (includeManual || name.startsWith('auto-'))).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }
  // Validity belongs to a particular version of a backup, not just its name.
  const validated = new Map()
  function keep(bytes, kind) {
    mkdirSync(dir, { recursive: true })
    const timestamp = kind === 'auto' ? Math.max(Date.now(), lastBackup + 1, Number(backups()[0]?.slice(5, 18) ?? 0) + 1) : Date.now()
    const path = join(dir, `${kind}-${timestamp}-${randomUUID()}.json`)
    atomic(path, bytes)
    if (kind === 'auto') validated.set(path, stamp(path))
    return path
  }
  function load() {
    try {
      expected = stamp(file)
      if (expected !== null) return decode(readFileSync(file))
      if (!backups(true).length) return empty()
    } catch (error) { warning = error.message }
    try {
      for (const name of backups(true)) {
        let candidate
        try { candidate = decode(readFileSync(join(dir, name))) } catch { continue }
        // A backup may predate a completed or cancelled operation. Never auto-dispatch it.
        for (const group of candidate.groups) {
          for (const turn of group.agentTurns ?? []) {
            if (['done', 'error', 'stopped', 'limited', 'silent', 'tools-only'].includes(turn.status)) continue
            turn.status = 'stopped'
            turn.detail = '从备份恢复，未自动重放，请先核对原会话。'
          }
          for (const message of group.messages) {
            if (message.agentLog && message.status === 'running') {
              message.status = 'error'
              message.errorDetail = '从备份恢复，原执行结果未知。'
            }
          }
        }
        if (expected !== stamp(file)) throw new Error('原文件已变化。')
        if (expected !== null) keep(readFileSync(file), 'damaged')
        atomic(file, JSON.stringify(candidate))
        expected = stamp(file)
        recovered = true
        warning = `主存档异常，已从 ${name} 恢复。请核对最近消息及任务，未自动重放。`
        return candidate
      }
    } catch (error) { warning = error.message }
    locked = true
    warning = `无法安全读取群聊存档，已进入只读模式。请保留原文件并检查备份。${warning}`
    return empty()
  }
  const state = load()
  function ensureWritable() {
    if (!locked && stamp(file) !== expected) {
      locked = true
      warning = '存档已被其他进程修改，已停止写入，请重新加载插件。'
    }
    if (locked) throw new Error(warning)
  }
  function save(forceBackup = false) {
    ensureWritable()
    mkdirSync(dirname(file), { recursive: true })
    // Snapshot the last committed version, not the already-mutated in-memory state.
    if (expected !== null && (forceBackup || Date.now() - lastBackup >= 60_000)) {
      const bytes = readFileSync(file)
      decode(bytes)
      keep(bytes, 'auto')
      lastBackup = Date.now()
      let valid = 0
      for (const name of backups()) {
        const path = join(dir, name)
        try {
          const version = stamp(path)
          if (!version || validated.get(path) !== version) {
            decode(readFileSync(path))
            validated.set(path, version)
          }
        } catch { validated.delete(path); continue }
        if (++valid > 5) {
          rmSync(path, { force: true })
          validated.delete(path)
        }
      }
    }
    ensureWritable()
    atomic(file, JSON.stringify(state))
    expected = stamp(file)
  }
  function backup() {
    ensureWritable()
    const bytes = JSON.stringify(state)
    decode(bytes)
    return keep(bytes, 'manual')
  }
  return { state, save, backup, ensureWritable, get warning() { return warning }, get readOnly() { return locked }, get recovered() { return recovered } }
}
