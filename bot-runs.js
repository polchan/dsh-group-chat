import { randomUUID } from 'node:crypto'

const unsettled = new Set(['waiting', 'preparing', 'running', 'stopping', 'stop-failed'])
const now = () => new Date().toISOString()

/** Keep the ledger, not a second executable queue. Active entries are never replayed on mount. */
export function startBotRun(bots) {
  const selected = bots.filter(bot => !bot.isAgent)
  if (!selected.length) return undefined
  const run = { items: [] }
  for (let round = 1; round <= Math.max(...selected.map(bot => bot.replyRounds ?? 1)); round++) {
    for (const bot of selected) if ((bot.replyRounds ?? 1) >= round) enqueueBot(run, bot)
  }
  return run
}

export function enqueueBot(run, bot) {
  if (bot.isAgent) return
  const round = 1 + run.items.filter(item => item.memberId === bot.id).length
  const item = { memberId: bot.id, name: bot.name, round, status: 'waiting' }
  run.items.push(item)
  return item
}

export function finishBotItem(item, status, detail = '', at = now()) {
  item.status = status
  item.detail = String(detail).slice(0, 1000)
  item.endedAt = at
}

/** Called after normalization, before any scheduler launch. Preserve finished items and history. */
export function recoverBotRun(group, reason = '插件重载') {
  const items = group.botRun?.items
  if (!Array.isArray(items)) return false
  const pending = items.filter(item => unsettled.has(item?.status))
  if (!pending.length) return false
  const at = now()
  for (const item of pending) {
    finishBotItem(item, 'interrupted', item.status === 'waiting' ? '排队中断，未开始。' : '执行结果未知，可能已调用工具。', at)
  }
  const names = [...new Set(pending.map(item => item.name))].join('、')
  group.messages.push({ id: randomUUID(), role: 'system', name: '系统', emoji: '⚠️', at,
    text: `${reason}：普通机器人 ${names} 共 ${pending.length} 个回合中断，未自动重放。请核对工具操作和文件后，再决定是否重新点名发送。` })
  group.updatedAt = at
  return true
}

/** Pure projection: never expose Agent prompts, sessions or internal request IDs. */
export function taskSummary(group) {
  const startedAt = group.taskStartedAt
  if (!startedAt) return undefined
  const agents = group.agentTurns ?? []
  const bots = Array.isArray(group.botRun?.items) ? group.botRun.items : []
  const all = [...agents, ...bots]
  if (!all.length) return undefined
  const items = all.map((turn, index) => ({
    name: turn.name ?? group.members.find(member => member.id === turn.memberId)?.name ?? '已移除成员',
    status: turn.status, round: turn.round, kind: index < agents.length ? 'agent' : 'bot', detail: turn.detail ?? '',
  }))
  const endedAt = all.some(turn => unsettled.has(turn.status)) ? undefined : all.reduce((latest, turn) => {
    const end = turn.endedAt ?? group.updatedAt
    return end > latest ? end : latest
  }, startedAt)
  return { startedAt, endedAt, items }
}
