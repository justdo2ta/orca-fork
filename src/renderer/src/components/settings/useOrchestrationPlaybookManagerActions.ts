import type { Dispatch, SetStateAction } from 'react'
import { toast } from 'sonner'
import type { OrchestrationPlaybookScope } from '../../../../shared/orchestration-playbook-types'
import { useConfirmationDialog } from '@/components/confirmation-dialog-context'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import {
  createPlaybookDraft,
  draftToSaveInput,
  draftToSaveV2Input,
  isSavedPlaybookV2,
  type OrchestrationPlaybookDraft,
  type SavedOrchestrationPlaybook
} from './orchestration-playbook-draft'
import { reportOrchestrationPlaybookActionFailure } from './orchestration-playbook-action-error'
import { useOrchestrationPlaybookReloadAction } from './useOrchestrationPlaybookReloadAction'
import { useOrchestrationUnreadablePlaybookActions } from './useOrchestrationUnreadablePlaybookActions'
import { translate } from '@/i18n/i18n'

type Args = {
  controller: OrchestrationPlaybooksController
  selected: SavedOrchestrationPlaybook | undefined
  draft: OrchestrationPlaybookDraft | null
  scope: OrchestrationPlaybookScope
  canSave: boolean
  dirty: boolean
  assignmentCount: number
  setSelectedId: Dispatch<SetStateAction<string | null>>
  setDraft: Dispatch<SetStateAction<OrchestrationPlaybookDraft | null>>
}

export function useOrchestrationPlaybookManagerActions({
  controller,
  selected,
  draft,
  scope,
  canSave,
  dirty,
  assignmentCount,
  setSelectedId,
  setDraft
}: Args) {
  const confirm = useConfirmationDialog()
  const reportFailure = reportOrchestrationPlaybookActionFailure
  const unreadableActions = useOrchestrationUnreadablePlaybookActions(controller)
  const reload = useOrchestrationPlaybookReloadAction({
    controller,
    selected,
    dirty,
    setSelectedId,
    setDraft
  })

  const createNew = (): void => {
    const template = controller.catalog.builtIn[0]
    if (!template) {
      return
    }
    setSelectedId(null)
    setDraft({
      ...createPlaybookDraft(template),
      name: translate(
        'auto.components.settings.OrchestrationPlaybookManager.a367ac9b26',
        'Untitled Codex playbook'
      ),
      sourceTemplateId: template.id
    })
    controller.clearPreview()
  }

  const cloneTemplate = (templateId: string): void => {
    void controller
      .cloneTemplate(templateId)
      .then((playbook) => {
        setSelectedId(playbook.id)
        setDraft(createPlaybookDraft(playbook))
        toast.success(
          translate(
            'auto.components.settings.OrchestrationPlaybookManager.22c3ecda21',
            'Sample copied to saved playbooks.'
          )
        )
      })
      .catch(reportFailure)
  }

  const save = (): void => {
    if (!draft || !canSave) {
      return
    }
    const operation =
      draft.policy.schemaVersion === 2
        ? controller.saveV2(draftToSaveV2Input(draft))
        : controller.save(draftToSaveInput(draft))
    void operation
      .then((playbook) => {
        setSelectedId(playbook.id)
        setDraft(createPlaybookDraft(playbook))
        toast.success(
          translate(
            'auto.components.settings.OrchestrationPlaybookManager.a4873c3747',
            'Playbook saved.'
          )
        )
      })
      .catch(reportFailure)
  }

  const promoteV2 = (): void => {
    if (!selected || selected.policy.schemaVersion !== 1) {
      return
    }
    const source = selected
    void confirm({
      title: translate(
        'auto.components.settings.OrchestrationPlaybookManager.promoteV2Title',
        'Create a resource-enabled copy?'
      ),
      description: translate(
        'auto.components.settings.OrchestrationPlaybookManager.promoteV2Description',
        'The current v1 playbook remains unchanged. Orca creates a separate v2 copy for stage resources and access claims.'
      ),
      confirmLabel: translate(
        'auto.components.settings.OrchestrationPlaybookManager.promoteV2Confirm',
        'Create v2 copy'
      )
    })
      .then((accepted) => {
        if (!accepted) {
          return
        }
        return controller.promoteV2(source).then((playbook) => {
          setSelectedId(playbook.id)
          setDraft(createPlaybookDraft(playbook))
          toast.success(
            translate(
              'auto.components.settings.OrchestrationPlaybookManager.promoteV2Success',
              'Resource-enabled copy created.'
            )
          )
        })
      })
      .catch(reportFailure)
  }

  const remove = (): void => {
    if (!selected) {
      return
    }
    const playbook = selected
    void confirm({
      title: translate(
        'auto.components.settings.OrchestrationPlaybookManager.bbdc37f8dd',
        'Delete “{{name}}”?',
        { name: playbook.name }
      ),
      description:
        assignmentCount > 0
          ? translate(
              'auto.components.settings.OrchestrationPlaybookManager.7cf17f577f',
              'This also removes {{count}} scope assignments. Existing Runs keep their frozen snapshots.',
              { count: assignmentCount }
            )
          : translate(
              'auto.components.settings.OrchestrationPlaybookManager.10d2cb5f52',
              'Existing Runs keep their frozen snapshots.'
            ),
      confirmLabel: translate(
        'auto.components.settings.OrchestrationPlaybookManager.f6fdbe48dc',
        'Delete'
      ),
      confirmVariant: 'destructive'
    })
      .then((accepted) => {
        if (!accepted) {
          return
        }
        const operation = isSavedPlaybookV2(playbook)
          ? controller.removeV2(playbook)
          : controller.remove(playbook)
        return operation.then(() => {
          setSelectedId(null)
          setDraft(null)
          toast.success(
            translate(
              'auto.components.settings.OrchestrationPlaybookManager.8046eb2135',
              'Playbook deleted.'
            )
          )
        })
      })
      .catch(reportFailure)
  }

  const deactivate = (): void => {
    const global = scope.kind === 'global'
    void confirm({
      title: global
        ? translate(
            'auto.components.settings.OrchestrationPlaybookManager.30e22e5f4e',
            'Deactivate the global policy?'
          )
        : translate(
            'auto.components.settings.OrchestrationPlaybookManager.7435cc659e',
            'Remove this project override?'
          ),
      description: global
        ? translate(
            'auto.components.settings.OrchestrationPlaybookManager.8bf0541e34',
            'All projects on this host will fall back to project-specific assignments or repository and agent defaults. Existing Runs are unchanged.'
          )
        : translate(
            'auto.components.settings.OrchestrationPlaybookManager.c9f50857a8',
            'New Runs for this project will fall back to the global policy or repository and agent defaults. Existing Runs are unchanged.'
          ),
      confirmLabel: global
        ? translate(
            'auto.components.settings.OrchestrationPlaybookManager.ab644d646e',
            'Deactivate global policy'
          )
        : translate(
            'auto.components.settings.OrchestrationPlaybookManager.e2ebd104c3',
            'Remove override'
          )
    })
      .then((accepted) =>
        accepted
          ? selected?.policy.schemaVersion === 2
            ? controller.deactivateV2(scope)
            : controller.deactivate(scope)
          : undefined
      )
      .catch(reportFailure)
  }

  const activate = (): void => {
    if (selected) {
      const operation = isSavedPlaybookV2(selected)
        ? controller.activateV2(selected, scope)
        : controller.activate(selected, scope)
      void operation.catch(reportFailure)
    }
  }

  const preview = (): void => {
    if (selected) {
      void controller.loadPreview(selected.id).catch(reportFailure)
    }
  }

  return {
    activate,
    ...unreadableActions,
    cloneTemplate,
    createNew,
    deactivate,
    preview,
    promoteV2,
    reload,
    remove,
    save
  }
}

export type OrchestrationPlaybookManagerActions = ReturnType<
  typeof useOrchestrationPlaybookManagerActions
>
