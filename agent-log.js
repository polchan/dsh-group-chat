import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const limit = 12000
const pathFor = (dir, roomId, id) => join(dir, createHash('sha256').update(JSON.stringify([roomId, id])).digest('hex') + '.txt')

// Keep the hot snapshot small. Spill the complete plugin log only on first overflow.
export function appendLog(dir, roomId, message, line, warn) {
  const delta = (message.text ? '\n' : '') + line
  const text = message.text + delta
  if (text.length > limit && (!message.logTruncated || message.fullLogAvailable)) {
    try {
      const path = pathFor(dir, roomId, message.id)
      if (message.fullLogAvailable) {
        statSync(path) // Never recreate a missing history with only its latest line.
        appendFileSync(path, delta)
      } else {
        mkdirSync(dir, { recursive: true })
        writeFileSync(path, text, { flag: 'wx' })
        message.fullLogAvailable = true
      }
    } catch (error) {
      message.fullLogAvailable = false
      warn(`执行日志扩展存储不可用：${error.message}`)
    }
    message.logTruncated = true
  }
  message.text = text.slice(-limit)
}

export function readLog(dir, roomId, message) {
  if (!message.fullLogAvailable) throw new Error('仅保留了日志末尾，请核对原始 DSH 会话。')
  return readFileSync(pathFor(dir, roomId, message.id), 'utf8')
}
