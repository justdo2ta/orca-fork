import { Crown, Power, PowerOff } from 'lucide-react'
import type {
  EffectiveOrchestrationPlaybookAny,
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookScope
} from '../../../../shared/orchestration-playbook-types'
import type { SettingsProject } from './navigation/settings-project-list'
import { Button } from '../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { SettingsBadge, SettingsSubsectionHeader } from './form-controls/SettingsFormControls'
import { getScopeAssignment, scopeToValue, valueToScope } from './orchestration-playbook-draft'
import type { SavedOrchestrationPlaybook } from './orchestration-playbook-draft'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

type Props = {
  assignments: readonly OrchestrationPlaybookAssignment[]
  projects: readonly SettingsProject[]
  playbook: SavedOrchestrationPlaybook
  scope: OrchestrationPlaybookScope
  effective: EffectiveOrchestrationPlaybookAny | null
  effectiveError: string | null
  busy: boolean
  dirty: boolean
  onScopeChange: (scope: OrchestrationPlaybookScope) => void
  onActivate: () => void
  onDeactivate: () => void
}

function effectiveSourceLabel(source: EffectiveOrchestrationPlaybookAny['source']): string {
  if (source === 'project') {
    return translate(
      'auto.components.settings.OrchestrationPlaybookScopePanel.e0017aed1a',
      'project policy'
    )
  }
  if (source === 'global') {
    return translate(
      'auto.components.settings.OrchestrationPlaybookScopePanel.44685a3229',
      'global policy'
    )
  }
  return translate(
    'auto.components.settings.OrchestrationPlaybookScopePanel.dae6e2bd34',
    'explicit Run selection'
  )
}

export function OrchestrationPlaybookScopePanel({
  assignments,
  projects,
  playbook,
  scope,
  effective,
  effectiveError,
  busy,
  dirty,
  onScopeChange,
  onActivate,
  onDeactivate
}: Props): React.JSX.Element {
  const t = useTranslate()
  const direct = getScopeAssignment(assignments, scope)
  const manual = playbook.policy.activation === 'manual'
  const selectedIsDirect =
    !manual && direct?.playbookId === playbook.id && direct.playbookRevision === playbook.revision
  const staleDirect =
    direct?.playbookId === playbook.id && direct.playbookRevision !== playbook.revision
  const projectIdFlag = scope.kind === 'project' ? `--project-id ${scope.projectId}` : null

  return (
    <section className="space-y-3 rounded-lg border border-foreground/15 bg-foreground/[0.025] p-3">
      <SettingsSubsectionHeader
        title={t(
          'auto.components.settings.OrchestrationPlaybookScopePanel.975f1a9652',
          'Apply and prioritize'
        )}
        description={t(
          'auto.components.settings.OrchestrationPlaybookScopePanel.e81213abca',
          'Choose Global for every project on this host, or override it for one project.'
        )}
        action={
          <SettingsBadge tone="accent">
            {t(
              'auto.components.settings.OrchestrationPlaybookScopePanel.cc58fc1e19',
              'Highest policy priority'
            )}
          </SettingsBadge>
        }
      />
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 bg-background/50 p-2 text-xs">
        <Crown className="size-3.5" />
        <strong>
          {t('auto.components.settings.OrchestrationPlaybookScopePanel.b383a38159', 'Explicit Run')}
        </strong>
        <span>›</span>
        <strong>
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.66343939ae',
            'Project playbook'
          )}
        </strong>
        <span>›</span>
        <strong>
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.b1fda2ee7d',
            'Global playbook'
          )}
        </strong>
        <span>›</span>
        <span className="text-muted-foreground">
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.0e75496b2a',
            'repository and agent defaults'
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={scopeToValue(scope)}
          onValueChange={(value) => onScopeChange(valueToScope(value))}
        >
          <SelectTrigger
            size="sm"
            className="min-w-64"
            aria-label={t(
              'auto.components.settings.OrchestrationPlaybookScopePanel.35bbde001c',
              'Playbook scope'
            )}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="global">
              {t(
                'auto.components.settings.OrchestrationPlaybookScopePanel.bcb961d9af',
                'Global · all projects on this host'
              )}
            </SelectItem>
            {projects.map((project) => (
              <SelectItem key={project.project.id} value={`project:${project.project.id}`}>
                {t(
                  'auto.components.settings.OrchestrationPlaybookScopePanel.99ead5a536',
                  'Project · {{name}}',
                  { name: project.project.displayName }
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          disabled={busy || dirty || manual || selectedIsDirect}
          onClick={onActivate}
        >
          <Power />
          {selectedIsDirect
            ? t(
                'auto.components.settings.OrchestrationPlaybookScopePanel.8ee69f1152',
                'Active here'
              )
            : staleDirect
              ? t(
                  'auto.components.settings.OrchestrationPlaybookScopePanel.76d6e8f975',
                  'Reactivate latest revision'
                )
              : t(
                  'auto.components.settings.OrchestrationPlaybookScopePanel.001f9dbf09',
                  'Activate here'
                )}
        </Button>
        {direct ? (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onDeactivate}>
            <PowerOff />
            {scope.kind === 'global'
              ? t(
                  'auto.components.settings.OrchestrationPlaybookScopePanel.105498586d',
                  'Deactivate global policy'
                )
              : t(
                  'auto.components.settings.OrchestrationPlaybookScopePanel.0a393a305a',
                  'Remove project override'
                )}
          </Button>
        ) : null}
      </div>
      {dirty ? (
        <p className="text-xs text-status-warning-text">
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.cc1167ca9f',
            'Save changes before activation or preview.'
          )}
        </p>
      ) : manual ? (
        <p className="text-xs text-status-warning-text">
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.14457c80a9',
            'Manual playbooks can only be selected explicitly when starting a new Run.'
          )}
        </p>
      ) : staleDirect ? (
        <p className="text-xs text-status-warning-text">
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.f51ab703ac',
            'This scope still points to an older revision. Reactivate before starting a new Run.'
          )}
        </p>
      ) : null}
      {scope.kind === 'project' ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'auto.components.settings.OrchestrationPlaybookScopePanel.5f8754491d',
            'Project ID for CLI Runs:'
          )}{' '}
          <code className="select-all rounded bg-muted px-1 py-0.5">{projectIdFlag}</code>
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground" data-testid="effective-playbook">
        {effectiveError
          ? t(
              'auto.components.settings.OrchestrationPlaybookScopePanel.a122ce76cc',
              'Effective policy could not be resolved: {{error}}',
              { error: effectiveError }
            )
          : effective
            ? t(
                'auto.components.settings.OrchestrationPlaybookScopePanel.3ca372cead',
                'Effective policy: {{name}} ({{source}})',
                { name: effective.playbook.name, source: effectiveSourceLabel(effective.source) }
              )
            : t(
                'auto.components.settings.OrchestrationPlaybookScopePanel.82c04cb345',
                'No saved playbook is active for this scope.'
              )}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          'auto.components.settings.OrchestrationPlaybookScopePanel.1bad71a9a7',
          'Activation changes only new Runs. Existing Runs keep their frozen policy snapshot.'
        )}
      </p>
    </section>
  )
}
