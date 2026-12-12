import { createHash, randomUUID } from 'node:crypto'

/** Monotonic across a burst of same-millisecond events; seed each activation from wall time. */
export function revisionClock() {
  let high = 0
  return () => (high = Math.max(high + 1, Date.now() * 1000))
}

export function pageOf(group, limits) {
  const limit = Number.isSafeInteger(limits?.[group.id]) ? Math.max(1, limits[group.id]) : 100
  return { messageCount: group.messages.length, messages: group.messages.slice(-limit) }
}

export function deliveryKey(request) {
  return createHash('sha256').update(JSON.stringify([
    request.text, request.mentions ?? [], request.editMessageId ?? '',
    (request.attachments ?? []).map(item => [item.id, item.path, item.name]),
  ])).digest('hex')
}

// A short receipt tail also covers a retry after editing away the original message.
export function receiptFor(group, requestId) {
  if (!requestId) return undefined
  return group.receipts?.find(item => item.requestId === requestId) ??
    group.messages.find(item => item.role === 'user' && item.requestId === requestId)
}

/** The durable commit precedes both the HTTP acknowledgement and any model/tool side effect. */
export function commitMessage(group, request, turns, commit) {
  const { text, attachments, requestId, digest, editIndex } = request
  const at = new Date().toISOString()
  const message = { id: randomUUID(), role: 'user', name: '我', emoji: '🙂', text, at,
    ...(requestId ? { requestId, digest } : {}), ...(attachments.length ? { attachments } : {}) }
  const previous = { messages: group.messages, agentTurns: group.agentTurns, updatedAt: group.updatedAt, receipts: group.receipts }
  group.messages = group.messages.slice(0, editIndex)
  group.messages.push(message)
  group.agentTurns = turns
  group.updatedAt = at
  if (requestId) group.receipts = [...(group.receipts ?? []).slice(-2047), { requestId, digest }]
  try {
    commit(editIndex !== undefined)
  } catch (error) {
    Object.assign(group, previous)
    throw error
  }
}
