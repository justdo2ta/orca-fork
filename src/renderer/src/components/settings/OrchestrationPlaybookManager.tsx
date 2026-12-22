import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { OrchestrationPlaybookScope } from '../../../../shared/orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicyAny } from '../../../../shared/orchestration-playbook-validation'
import { useOrchestrationPlaybookRuntimeTarget } from '@/hooks/useOrchestrationPlaybookRuntimeTarget'
import { useOrchestrationPlaybooks } from '@/hooks/useOrchestrationPlaybooks'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsBadge, SettingsSubsectionHeader } from './form-controls/SettingsFormControls'
import { buildSettingsProjectList } from './navigation/settings-project-list'
import {
  createPlaybookDraft,
  isPlaybookDraftDirty,
  type OrchestrationPlaybookDraft
} from './orchestration-playbook-draft'
import { OrchestrationPlaybookHostSelect } from './OrchestrationPlaybookHostSelect'
import { OrchestrationPlaybookAvailability } from './OrchestrationPlaybookStatus'
import { OrchestrationPlaybookTemplates } from './OrchestrationPlaybookTemplates'
import { OrchestrationUnreadablePlaybooks } from './OrchestrationUnreadablePlaybooks'
import { OrchestrationPlaybookEditor } from './OrchestrationPlaybookEditor'
import { useOrchestrationPlaybookManagerActions } from './useOrchestrationPlaybookManagerActions'
import { useTranslate } from '@/i18n/use-translate'

export function OrchestrationPlaybookManager(): React.JSX.Element {
  const t = useTranslate()
  const host = useOrchestrationPlaybookRuntimeTarget()
  const controller = useOrchestrationPlaybooks(host.target)
  const repos = useAppStoreKey('repos')
  const projects = useMemo(() => buildSettingsProjectList(repos), [repos])
  const editorTargetKeyRef = useRef(controller.targetKey)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<OrchestrationPlaybookDraft | null>(null)
  const [scope, setScope] = useState<OrchestrationPlaybookScope>({ kind: 'global' })
  const savedPlaybooks = useMemo(
    () => [...controller.catalog.savedV2, ...controller.catalog.saved],
    [controller.catalog.saved, controller.catalog.savedV2]
  )
  const selected = savedPlaybooks.find((playbook) => playbook.id === selectedId)
  const dirty = draft ? isPlaybookDraftDirty(draft, selected) : false
  const issues = draft ? validateOrchestrationPlaybookPolicyAny(draft.policy) : []
  const canSave = Boolean(draft?.name.trim()) && issues.length === 0 && dirty
  const selectedAssignments =
    selected?.policy.schemaVersion === 2
      ? controller.catalog.assignmentsV2
      : controller.catalog.assignments
  const assignmentCount = selected
    ? selectedAssignments.filter((assignment) => assignment.playbookId === selected.id).length
    : 0
  const resolvePolicy = controller.resolve
  const availability = controller.availability
  const targetKey = controller.targetKey
  const actions = useOrchestrationPlaybookManagerActions({
    controller,
    selected,
    draft,
    scope,
    canSave,
    dirty,
    assignmentCount,
    setSelectedId,
    setDraft
  })

  useEffect(() => {
    if (editorTargetKeyRef.current === controller.targetKey) {
      return
    }
    editorTargetKeyRef.current = controller.targetKey
    setSelectedId(null)
    setDraft(null)
    setScope({ kind: 'global' })
  }, [controller.targetKey])

  useEffect(() => {
    if (draft && !draft.id) {
      return
    }
    if (draft?.id && savedPlaybooks.some((playbook) => playbook.id === draft.id)) {
      return
    }
    const next = savedPlaybooks[0]
    if (next) {
      setSelectedId(next.id)
      setDraft(createPlaybookDraft(next))
    }
  }, [draft, savedPlaybooks])

  useEffect(() => {
    if (availability === 'supported') {
      void resolvePolicy(scope)
    }
  }, [availability, resolvePolicy, scope, selectedAssignments, targetKey])

  const selectPlaybook = (id: string): void => {
    const next = savedPlaybooks.find((playbook) => playbook.id === id)
    if (next) {
      setSelectedId(id)
      setDraft(createPlaybookDraft(next))
      controller.clearPreview()
    }
  }

  return (
    <div className="space-y-5 rounded-xl border border-border/70 bg-muted/10 p-4">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.OrchestrationPlaybookManager.e907324be0',
          'Orchestration playbooks'
        )}
        description={t(
          'auto.components.settings.OrchestrationPlaybookManager.85a36e24db',
          'Save, edit, preview, and activate Codex-led multi-agent policies.'
        )}
        action={
          controller.availability === 'supported' ? (
            <Button type="button" size="sm" variant="outline" onClick={actions.createNew}>
              <Plus />
              {t(
                'auto.components.settings.OrchestrationPlaybookManager.a7f9a480c4',
                'New playbook'
              )}
            </Button>
          ) : undefined
        }
      />
      <OrchestrationPlaybookHostSelect {...host} onChange={host.setSelectedKey} />

      {controller.availability !== 'supported' ? (
        <OrchestrationPlaybookAvailability controller={controller} />
      ) : (
        <>
          <OrchestrationPlaybookTemplates
            templates={controller.catalog.builtIn}
            busy={controller.busy}
            onClone={actions.cloneTemplate}
          />
          <section className="space-y-3 border-t border-border/60 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <h3 className="text-sm font-semibold">
                  {t(
                    'auto.components.settings.OrchestrationPlaybookManager.eab28ee2c8',
                    'Saved playbooks'
                  )}
                </h3>
                <SettingsBadge>{savedPlaybooks.length}</SettingsBadge>
              </div>
              {savedPlaybooks.length > 0 ? (
                <Select value={selectedId ?? ''} onValueChange={selectPlaybook}>
                  <SelectTrigger
                    size="sm"
                    className="min-w-64"
                    aria-label={t(
                      'auto.components.settings.OrchestrationPlaybookManager.2c655929af',
                      'Saved playbook'
                    )}
                  >
                    <SelectValue
                      placeholder={t(
                        'auto.components.settings.OrchestrationPlaybookManager.5a9e7fce0e',
                        'Select a playbook'
                      )}
                    />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {savedPlaybooks.map((playbook) => (
                      <SelectItem key={playbook.id} value={playbook.id}>
                        {t(
                          'auto.components.settings.OrchestrationPlaybookManager.03ba1dc598',
                          '{{name}} · revision {{revision}} · v{{version}}',
                          {
                            name: playbook.name,
                            revision: playbook.revision,
                            version: playbook.policy.schemaVersion
                          }
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>

            {draft ? (
              <OrchestrationPlaybookEditor
                actions={actions}
                assignmentCount={assignmentCount}
                assignments={selectedAssignments}
                canSave={canSave}
                controller={controller}
                dirty={dirty}
                draft={draft}
                issues={issues}
                projects={projects}
                scope={scope}
                selected={selected}
                target={host.target}
                onDraftChange={setDraft}
                onScopeChange={setScope}
              />
            ) : (
              <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                {t(
                  'auto.components.settings.OrchestrationPlaybookManager.99a81ab89f',
                  'Create a playbook or customize one of the three samples above.'
                )}
              </p>
            )}
          </section>
          <OrchestrationUnreadablePlaybooks
            policyVersion={1}
            unreadable={controller.catalog.unreadable}
            assignments={controller.catalog.assignments}
            busy={controller.busy}
            onClearAssignments={actions.clearUnreadableAssignments}
            onDelete={actions.removeUnreadable}
          />
          <OrchestrationUnreadablePlaybooks
            policyVersion={2}
            unreadable={controller.catalog.unreadableV2}
            assignments={controller.catalog.assignmentsV2}
            busy={controller.busy}
            onClearAssignments={actions.clearUnreadableAssignmentsV2}
            onDelete={actions.removeUnreadableV2}
          />
          {controller.error ? <p className="text-xs text-destructive">{controller.error}</p> : null}
        </>
      )}
    </div>
  )
}
