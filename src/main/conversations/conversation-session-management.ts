import { ConversationIdSchema, ConversationRenameSchema } from '../../shared/conversation-schemas'
import type { ConversationSession, ConversationSummary } from '../../shared/conversation-types'
import type { ConversationRecord, ConversationRepository } from './conversation-repository'

export function touchConversationSession(session: ConversationSession): void {
  session.updatedAt = Date.now()
  session.revision += 1
}

export function listConversationSummaries(
  records: Map<string, ConversationRecord>
): ConversationSummary[] {
  return [...records.values()]
    .map(({ session }) => {
      const { messages: _messages, citations: _citations, ...summary } = session
      return structuredClone(summary)
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function renameConversationSession(
  repository: ConversationRepository,
  records: Map<string, ConversationRecord>,
  id: string,
  title: string
): Promise<ConversationSession> {
  const input = ConversationRenameSchema.parse({ id, title })
  const record = records.get(input.id)
  if (!record) {
    throw new Error('Conversation not found')
  }
  const updated = structuredClone(record)
  updated.titleEdited = true
  updated.session.title = input.title
  touchConversationSession(updated.session)
  await repository.save(updated)
  // 실행 중인 응답이 참조하는 객체와 저장 중 도착한 출력을 유지한다.
  record.titleEdited = true
  record.session.title = input.title
  record.session.updatedAt = Math.max(record.session.updatedAt, updated.session.updatedAt)
  record.session.revision += 1
  return structuredClone(record.session)
}

export async function deleteConversationSession(
  repository: ConversationRepository,
  records: Map<string, ConversationRecord>,
  running: Map<string, AbortController>,
  id: string
): Promise<void> {
  ConversationIdSchema.parse({ id })
  const record = records.get(id)
  if (record?.session.status === 'working' || running.has(id)) {
    throw new Error('Conversation is working. Wait for it to finish before deleting.')
  }
  if (!record) {
    return
  }
  await repository.delete(id)
  records.delete(id)
}
