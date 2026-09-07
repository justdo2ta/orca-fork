import type {
  OrchestrationPlaybookScope,
  UnreadableOrchestrationPlaybook
} from '../../../../shared/orchestration-playbook-types'
import { useConfirmationDialog } from '@/components/confirmation-dialog-context'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import { reportOrchestrationPlaybookActionFailure } from './orchestration-playbook-action-error'
import { translate } from '@/i18n/i18n'

export function useOrchestrationUnreadablePlaybookActions(
  controller: OrchestrationPlaybooksController
) {
  const confirm = useConfirmationDialog()

  const clearAssignments = (
    playbook: UnreadableOrchestrationPlaybook,
    scopes: OrchestrationPlaybookScope[],
    policyVersion: 1 | 2
  ): void => {
    void confirm({
      title: translate(
        'auto.components.settings.OrchestrationPlaybookManager.c7ecbc3147',
        'Clear assignments for “{{name}}”?',
        { name: playbook.name }
      ),
      description: translate(
        'auto.components.settings.OrchestrationPlaybookManager.42cd0dd58d',
        '{{count}} scope assignments will be removed. Existing Runs are unchanged.',
        { count: scopes.length }
      ),
      confirmLabel: translate(
        'auto.components.settings.OrchestrationPlaybookManager.83b5085f27',
        'Clear assignments'
      )
    })
      .then((accepted) => {
        if (!accepted) {
          return undefined
        }
        return policyVersion === 2
          ? controller.deactivateManyV2(scopes)
          : controller.deactivateMany(scopes)
      })
      .catch(reportOrchestrationPlaybookActionFailure)
  }

  const remove = (playbook: UnreadableOrchestrationPlaybook, policyVersion: 1 | 2): void => {
    const assignments =
      policyVersion === 2 ? controller.catalog.assignmentsV2 : controller.catalog.assignments
    const count = assignments.filter((assignment) => assignment.playbookId === playbook.id).length
    void confirm({
      title: translate(
        'auto.components.settings.OrchestrationPlaybookManager.848dd88d1e',
        'Delete unusable playbook “{{name}}”?',
        { name: playbook.name }
      ),
      description: translate(
        'auto.components.settings.OrchestrationPlaybookManager.d78c2f5d43',
        'This permanently deletes the saved record and its {{count}} scope assignments. Existing Runs are unchanged.',
        { count }
      ),
      confirmLabel: translate(
        'auto.components.settings.OrchestrationPlaybookManager.f6fdbe48dc',
        'Delete'
      ),
      confirmVariant: 'destructive'
    })
      .then((accepted) => {
        if (!accepted) {
          return undefined
        }
        return policyVersion === 2
          ? controller.removeUnreadableV2(playbook)
          : controller.removeUnreadable(playbook)
      })
      .catch(reportOrchestrationPlaybookActionFailure)
  }

  return {
    clearUnreadableAssignments: (
      playbook: UnreadableOrchestrationPlaybook,
      scopes: OrchestrationPlaybookScope[]
    ) => clearAssignments(playbook, scopes, 1),
    clearUnreadableAssignmentsV2: (
      playbook: UnreadableOrchestrationPlaybook,
      scopes: OrchestrationPlaybookScope[]
    ) => clearAssignments(playbook, scopes, 2),
    removeUnreadable: (playbook: UnreadableOrchestrationPlaybook) => remove(playbook, 1),
    removeUnreadableV2: (playbook: UnreadableOrchestrationPlaybook) => remove(playbook, 2)
  }
}
