import { translate } from '@/i18n/i18n'

export function conversationManagementError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  if (/No handler registered for ['"]conversation:(?:delete|rename)['"]/.test(message)) {
    return translate(
      'conversation.managementRestartRequired',
      'The running Orca app has not loaded conversation management yet. Fully quit Orca and start it again. Reloading the window is not enough.'
    )
  }
  return message
}
