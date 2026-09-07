import type { ConversationCreate } from '../../shared/conversation-types'

export function validateConversationRequestKey(value: string): void {
  if (typeof value !== 'string' || !/^[\w-]{1,128}$/.test(value)) {
    throw new Error('Invalid request ID')
  }
}

export function conversationCreateFingerprint(args: ConversationCreate): string {
  const target = args.target
  if (!target || !['general', 'project'].includes(target.kind)) {
    throw new Error('Invalid conversation target')
  }
  return JSON.stringify([
    args.agentId,
    target.kind,
    target.kind === 'project'
      ? [target.projectId, target.setupId, target.workspaceId ?? null]
      : null,
    args.options.modelId ?? null,
    args.options.effortId ?? null
  ])
}
