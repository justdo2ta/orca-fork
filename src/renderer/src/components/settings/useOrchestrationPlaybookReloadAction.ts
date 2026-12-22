import type { Dispatch, SetStateAction } from 'react'
import { toast } from 'sonner'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import { reportOrchestrationPlaybookActionFailure } from './orchestration-playbook-action-error'
import {
  createPlaybookDraft,
  type SavedOrchestrationPlaybook,
  type OrchestrationPlaybookDraft
} from './orchestration-playbook-draft'
import { useTranslate } from '@/i18n/use-translate'

type Args = {
  controller: OrchestrationPlaybooksController
  selected: SavedOrchestrationPlaybook | undefined
  dirty: boolean
  setSelectedId: Dispatch<SetStateAction<string | null>>
  setDraft: Dispatch<SetStateAction<OrchestrationPlaybookDraft | null>>
}

export function useOrchestrationPlaybookReloadAction({
  controller,
  selected,
  dirty,
  setSelectedId,
  setDraft
}: Args): () => void {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  return () => {
    if (!selected) {
      return
    }
    const playbookId = selected.id
    const performReload = async (): Promise<void> => {
      const catalog = await controller.refresh({ preserveEditor: true, throwOnError: true })
      if (!catalog) {
        return
      }
      controller.clearPreview()
      const candidates = selected.policy.schemaVersion === 2 ? catalog.savedV2 : catalog.saved
      const latest = candidates.find((playbook) => playbook.id === playbookId)
      if (!latest) {
        throw new Error(
          t(
            'auto.components.settings.OrchestrationPlaybookManager.reloadMissing',
            'The saved playbook no longer exists on this host.'
          )
        )
      }
      setSelectedId(latest.id)
      setDraft(createPlaybookDraft(latest))
      toast.success(
        t(
          'auto.components.settings.OrchestrationPlaybookManager.reloadSuccess',
          'Latest saved revision loaded.'
        )
      )
    }
    if (!dirty) {
      void performReload().catch(reportOrchestrationPlaybookActionFailure)
      return
    }
    void confirm({
      title: t(
        'auto.components.settings.OrchestrationPlaybookManager.reloadTitle',
        'Reload the saved version?'
      ),
      description: t(
        'auto.components.settings.OrchestrationPlaybookManager.reloadDescription',
        'This discards your unsaved changes and fetches the latest revision from the selected host.'
      ),
      confirmLabel: t(
        'auto.components.settings.OrchestrationPlaybookManager.reloadConfirm',
        'Discard and reload'
      ),
      confirmVariant: 'destructive'
    })
      .then((accepted) => (accepted ? performReload() : undefined))
      .catch(reportOrchestrationPlaybookActionFailure)
  }
}
