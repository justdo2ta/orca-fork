import { Layers3, RefreshCw, Save, Trash2 } from 'lucide-react'
import type {
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookScope,
  OrchestrationPlaybookValidationIssue
} from '../../../../shared/orchestration-playbook-types'
import type { RuntimeClientTarget } from '@/runtime/runtime-rpc-client'
import type { OrchestrationPlaybooksController } from '@/hooks/useOrchestrationPlaybooks'
import { Button } from '../ui/button'
import type { SettingsProject } from './settings-project-list'
import type {
  OrchestrationPlaybookDraft,
  SavedOrchestrationPlaybook
} from './orchestration-playbook-draft'
import { OrchestrationPlaybookBasics } from './OrchestrationPlaybookBasics'
import { OrchestrationPlaybookPreviewPanel } from './OrchestrationPlaybookPreviewPanel'
import { OrchestrationPlaybookRules } from './OrchestrationPlaybookRules'
import { OrchestrationPlaybookScopePanel } from './OrchestrationPlaybookScopePanel'
import { OrchestrationPlaybookValidationIssues } from './OrchestrationPlaybookStatus'
import { OrchestrationPlaybookWorkers } from './OrchestrationPlaybookWorkers'
import { OrchestrationPlaybookWorkflow } from './OrchestrationPlaybookWorkflow'
import type { OrchestrationPlaybookManagerActions } from './useOrchestrationPlaybookManagerActions'
import { translate } from '@/i18n/i18n'

type Props = {
  actions: OrchestrationPlaybookManagerActions
  assignmentCount: number
  assignments: readonly OrchestrationPlaybookAssignment[]
  canSave: boolean
  controller: OrchestrationPlaybooksController
  dirty: boolean
  draft: OrchestrationPlaybookDraft
  issues: readonly OrchestrationPlaybookValidationIssue[]
  projects: readonly SettingsProject[]
  scope: OrchestrationPlaybookScope
  selected: SavedOrchestrationPlaybook | undefined
  target: RuntimeClientTarget | null
  onDraftChange: (draft: OrchestrationPlaybookDraft) => void
  onScopeChange: (scope: OrchestrationPlaybookScope) => void
}

export function OrchestrationPlaybookEditor({
  actions,
  assignmentCount,
  assignments,
  canSave,
  controller,
  dirty,
  draft,
  issues,
  projects,
  scope,
  selected,
  target,
  onDraftChange,
  onScopeChange
}: Props): React.JSX.Element {
  return (
    <div className="space-y-5 rounded-lg border border-border/70 bg-background/50 p-4">
      <OrchestrationPlaybookBasics draft={draft} onChange={onDraftChange} />
      <OrchestrationPlaybookWorkers draft={draft} onChange={onDraftChange} />
      <OrchestrationPlaybookWorkflow
        draft={draft}
        target={target}
        projectId={scope.kind === 'project' ? scope.projectId : undefined}
        onChange={onDraftChange}
      />
      {selected?.policy.schemaVersion === 1 && controller.supportsPolicyV2 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-3">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">
              {translate(
                'auto.components.settings.OrchestrationPlaybookManager.promoteV2Heading',
                'Stage resources require policy v2'
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {translate(
                'auto.components.settings.OrchestrationPlaybookManager.promoteV2Hint',
                'Create a separate v2 copy. This saved v1 playbook and its assignments remain unchanged.'
              )}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={controller.busy || dirty}
            onClick={actions.promoteV2}
          >
            <Layers3 />
            {translate(
              'auto.components.settings.OrchestrationPlaybookManager.promoteV2Button',
              'Enable stage resources'
            )}
          </Button>
        </div>
      ) : null}
      <OrchestrationPlaybookRules draft={draft} onChange={onDraftChange} />
      {issues.length > 0 ? <OrchestrationPlaybookValidationIssues issues={issues} /> : null}
      {dirty && assignmentCount > 0 ? (
        <p className="text-xs text-amber-600">
          {translate(
            'auto.components.settings.OrchestrationPlaybookManager.44db535a6f',
            'Saving this assigned playbook changes the policy for future new Runs in {{count}} scopes. Existing Runs remain unchanged.',
            { count: assignmentCount }
          )}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
        {selected ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={controller.busy}
              onClick={actions.reload}
            >
              <RefreshCw />
              {translate(
                'auto.components.settings.OrchestrationPlaybookManager.reloadButton',
                'Reload saved version'
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={controller.busy}
              onClick={actions.remove}
            >
              <Trash2 />
              {translate(
                'auto.components.settings.OrchestrationPlaybookManager.f6fdbe48dc',
                'Delete'
              )}
            </Button>
          </>
        ) : null}
        <Button
          type="button"
          size="sm"
          disabled={!canSave || controller.busy}
          onClick={actions.save}
        >
          <Save />
          {controller.busy
            ? translate(
                'auto.components.settings.OrchestrationPlaybookManager.31bc42fd75',
                'Saving…'
              )
            : translate(
                'auto.components.settings.OrchestrationPlaybookManager.a2389e7c1a',
                'Save changes'
              )}
        </Button>
      </div>
      {selected && draft.id === selected.id ? (
        <>
          <OrchestrationPlaybookScopePanel
            assignments={assignments}
            projects={projects}
            playbook={selected}
            scope={scope}
            effective={controller.effective}
            effectiveError={controller.effectiveError}
            busy={controller.busy}
            dirty={dirty}
            onScopeChange={onScopeChange}
            onActivate={actions.activate}
            onDeactivate={actions.deactivate}
          />
          <OrchestrationPlaybookPreviewPanel
            preview={controller.preview}
            busy={controller.busy}
            dirty={dirty}
            onPreview={actions.preview}
          />
        </>
      ) : null}
    </div>
  )
}
