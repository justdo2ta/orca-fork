import { describe, expect, it } from 'vitest'
import type { ConversationSession } from '../../shared/conversation-types'
import { buildConversationPrompt } from './conversation-prompt'

function session(messages: ConversationSession['messages']): ConversationSession {
  return {
    id: 'test',
    title: 'Test',
    agentId: 'claude',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: 0,
    updatedAt: 0,
    status: 'idle',
    messages,
    citations: []
  }
}

describe('buildConversationPrompt', () => {
  it('keeps the latest question and reports history omitted by the character budget', () => {
    const result = buildConversationPrompt(
      session([
        { id: 'first', role: 'user', text: 'Old question', createdAt: 0 },
        { id: 'reply', role: 'assistant', text: 'x'.repeat(200_000), createdAt: 1 },
        { id: 'latest', role: 'user', text: 'Newest question', createdAt: 2 }
      ])
    )
    expect(result.historyTruncated).toBe(true)
    expect(result.prompt).toContain('Newest question')
    expect(result.prompt).not.toContain('Old question')
    expect(result.prompt).toContain('earlier conversation text was omitted')
    expect(result.prompt.length).toBeLessThan(33_000)
  })

  it('reports message-count truncation independently from project excerpts', () => {
    const result = buildConversationPrompt(
      session(
        Array.from({ length: 20 }, (_, index) => ({
          id: String(index),
          role: 'user',
          text: `Question number ${index}`,
          createdAt: index
        }))
      )
    )
    expect(result.historyTruncated).toBe(true)
    expect(result.prompt).not.toContain('Question number 0')
    expect(result.prompt).toContain('Question number 19')
    expect(result.prompt).not.toContain('PROJECT EXCERPTS')
  })

  it('does not claim history was omitted when all messages fit', () => {
    const result = buildConversationPrompt(
      session([{ id: 'first', role: 'user', text: 'A question', createdAt: 0 }]),
      { text: 'code', citations: [], truncated: true }
    )
    expect(result.historyTruncated).toBe(false)
    expect(result.prompt).not.toContain('earlier conversation text was omitted')
  })
})
