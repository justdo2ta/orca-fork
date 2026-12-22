import type { ConversationSummary } from '../../../../shared/conversation-types'

export type ConversationHistoryGroup = 'today' | 'yesterday' | 'week' | 'earlier'

export function conversationHistoryGroup(timestamp: number, now: Date): ConversationHistoryGroup {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  if (timestamp >= today.getTime()) {
    return 'today'
  }
  if (timestamp >= yesterday.getTime()) {
    return 'yesterday'
  }
  if (timestamp >= week.getTime()) {
    return 'week'
  }
  return 'earlier'
}

export function filterConversationHistory(
  history: readonly ConversationSummary[],
  query: string,
  generalLabel: string
): ConversationSummary[] {
  const normalized = query.trim().toLocaleLowerCase()
  return history.filter((session) => {
    const target = session.target.kind === 'general' ? generalLabel : session.targetLabel
    return `${session.title}\n${target}`.toLocaleLowerCase().includes(normalized)
  })
}

export function groupConversationHistory(
  history: readonly ConversationSummary[],
  now: Date = new Date()
): { key: ConversationHistoryGroup; sessions: ConversationSummary[] }[] {
  const groups: Record<ConversationHistoryGroup, ConversationSummary[]> = {
    today: [],
    yesterday: [],
    week: [],
    earlier: []
  }
  for (const session of history) {
    groups[conversationHistoryGroup(session.updatedAt, now)].push(session)
  }
  return (Object.keys(groups) as ConversationHistoryGroup[])
    .filter((key) => groups[key].length > 0)
    .map((key) => ({ key, sessions: groups[key] }))
}
