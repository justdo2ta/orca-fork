import { describe, expect, it } from 'vitest'
import type { ConversationSummary } from '../../../../shared/conversation-types'
import {
  conversationHistoryGroup,
  filterConversationHistory,
  groupConversationHistory
} from './conversation-history-groups'

const now = new Date(2026, 8, 7, 12)
function summary(id: string, overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id,
    title: id,
    agentId: 'claude',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: now.getTime(),
    updatedAt: now.getTime(),
    status: 'idle',
    ...overrides
  }
}

describe('conversation history grouping and search', () => {
  it('uses local calendar boundaries and nonoverlapping seven calendar days', () => {
    expect(conversationHistoryGroup(new Date(2026, 8, 7).getTime(), now)).toBe('today')
    expect(conversationHistoryGroup(new Date(2026, 8, 6, 23, 59).getTime(), now)).toBe('yesterday')
    expect(conversationHistoryGroup(new Date(2026, 8, 6).getTime(), now)).toBe('yesterday')
    expect(conversationHistoryGroup(new Date(2026, 8, 1).getTime(), now)).toBe('week')
    expect(conversationHistoryGroup(new Date(2026, 7, 31, 23, 59).getTime(), now)).toBe('earlier')
  })

  it('preserves controller ordering and excludes empty date groups', () => {
    const sessions = [summary('a'), summary('b'), summary('c', { updatedAt: 1 })]
    expect(
      groupConversationHistory(sessions, now).map((group) => [
        group.key,
        group.sessions.map((session) => session.id)
      ])
    ).toEqual([
      ['today', ['a', 'b']],
      ['earlier', ['c']]
    ])
  })

  it('searches titles and displayed project names with case and whitespace normalization', () => {
    const sessions = [
      summary('일정 정리'),
      summary('API 점검', {
        target: { kind: 'project', projectId: 'p', setupId: 's' },
        targetLabel: 'Orca-Fork'
      })
    ]
    expect(
      filterConversationHistory(sessions, '  api ', '일반').map((session) => session.id)
    ).toEqual(['API 점검'])
    expect(
      filterConversationHistory(sessions, 'orca', '일반').map((session) => session.id)
    ).toEqual(['API 점검'])
    expect(
      filterConversationHistory(sessions, '일반', '일반').map((session) => session.id)
    ).toEqual(['일정 정리'])
    expect(filterConversationHistory(sessions, 'claude', '일반')).toEqual([])
  })
})
