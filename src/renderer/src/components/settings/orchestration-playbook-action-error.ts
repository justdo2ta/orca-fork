import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'

export function reportOrchestrationPlaybookActionFailure(error: unknown): void {
  toast.error(
    error instanceof Error && error.message.trim()
      ? error.message
      : translate(
          'auto.components.settings.OrchestrationPlaybookManager.actionFailed',
          'Orchestration action failed. Try again.'
        )
  )
}
