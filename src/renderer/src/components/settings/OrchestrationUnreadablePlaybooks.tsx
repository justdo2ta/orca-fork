import { AlertTriangle, Link2Off, Trash2 } from 'lucide-react'
import type {
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookScope,
  UnreadableOrchestrationPlaybook
} from '../../../../shared/orchestration-playbook-types'
import { Button } from '../ui/button'
import { SettingsBadge, SettingsSubsectionHeader } from './form-controls/SettingsFormControls'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

type Props = {
  policyVersion: 1 | 2
  unreadable: readonly UnreadableOrchestrationPlaybook[]
  assignments: readonly OrchestrationPlaybookAssignment[]
  busy: boolean
  onClearAssignments: (
    playbook: UnreadableOrchestrationPlaybook,
    scopes: OrchestrationPlaybookScope[]
  ) => void
  onDelete: (playbook: UnreadableOrchestrationPlaybook) => void
}

function scopeLabel(scope: OrchestrationPlaybookScope): string {
  return scope.kind === 'global'
    ? translate('auto.components.settings.OrchestrationUnreadablePlaybooks.3ea3e45945', 'Global')
    : translate(
        'auto.components.settings.OrchestrationUnreadablePlaybooks.10f3362530',
        'Project {{id}}',
        { id: scope.projectId }
      )
}

export function OrchestrationUnreadablePlaybooks({
  policyVersion,
  unreadable,
  assignments,
  busy,
  onClearAssignments,
  onDelete
}: Props): React.JSX.Element | null {
  const t = useTranslate()
  if (unreadable.length === 0) {
    return null
  }
  return (
    <section className="space-y-3 rounded-lg border border-status-warning-border bg-status-warning-background p-3">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.OrchestrationUnreadablePlaybooks.b5510aa8e5',
          'Unusable saved playbooks'
        )}
        description={t(
          'auto.components.settings.OrchestrationUnreadablePlaybooks.8763b9d8f1',
          'These policies cannot be edited by this Orca version. Clear their assignments or delete them.'
        )}
        action={
          <div className="flex items-center gap-1">
            <SettingsBadge>v{policyVersion}</SettingsBadge>
            <SettingsBadge>
              <AlertTriangle /> {unreadable.length}
            </SettingsBadge>
          </div>
        }
      />
      <div className="space-y-2">
        {unreadable.map((playbook) => {
          const scopes = assignments
            .filter((assignment) => assignment.playbookId === playbook.id)
            .map((assignment) => assignment.scope)
          return (
            <article key={playbook.id} className="space-y-2 rounded-md border border-border/70 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {t(
                      'auto.components.settings.OrchestrationUnreadablePlaybooks.ec99d17d40',
                      '{{name}} · revision {{revision}}',
                      { name: playbook.name, revision: playbook.revision }
                    )}
                  </p>
                  <p className="break-words text-xs text-muted-foreground">{playbook.error}</p>
                </div>
                <div className="flex gap-2">
                  {scopes.length > 0 ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => onClearAssignments(playbook, scopes)}
                    >
                      <Link2Off />
                      {t(
                        'auto.components.settings.OrchestrationUnreadablePlaybooks.067ba31538',
                        'Clear assignments'
                      )}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => onDelete(playbook)}
                  >
                    <Trash2 />
                    {t(
                      'auto.components.settings.OrchestrationUnreadablePlaybooks.7aa601c33c',
                      'Delete'
                    )}
                  </Button>
                </div>
              </div>
              {scopes.length > 0 ? (
                <p className="text-xs text-status-warning-text">
                  {t(
                    'auto.components.settings.OrchestrationUnreadablePlaybooks.a7808dcb21',
                    'Assigned to: {{scopes}}',
                    { scopes: scopes.map(scopeLabel).join(', ') }
                  )}
                </p>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}
