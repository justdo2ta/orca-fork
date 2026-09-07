import { getExecutionHostLabel } from '../../../../shared/execution-host'
import type { ProjectHostSetup } from '../../../../shared/project-types'
import type { AgentResourceSetupAvailability } from '@/lib/agent-resource-setup-availability'
import { translate } from '@/i18n/i18n'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { getAgentResourceUnavailableReasonLabel } from './agent-resource-availability-label'
import type { SettingsProject } from './settings-project-list'

type Props = {
  projects: readonly SettingsProject[]
  selectedProject: SettingsProject | undefined
  selectedProjectId: string
  selectedSetup: ProjectHostSetup | undefined
  repoPath: string | null
  setupAvailabilityById: ReadonlyMap<string, AgentResourceSetupAvailability>
  disabled: boolean
  onProjectChange: (projectId: string) => void
  onSetupChange: (setup: ProjectHostSetup) => void
}

export function AgentResourceProjectControls({
  projects,
  selectedProject,
  selectedProjectId,
  selectedSetup,
  repoPath,
  setupAvailabilityById,
  disabled,
  onProjectChange,
  onSetupChange
}: Props): React.JSX.Element {
  return (
    <div className="grid gap-4 rounded-lg border border-border/70 bg-muted/10 p-4 md:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="agent-resources-project">
          {translate('auto.components.settings.AgentResourcesPane.project', 'Project')}
        </Label>
        <Select value={selectedProjectId} disabled={disabled} onValueChange={onProjectChange}>
          <SelectTrigger id="agent-resources-project">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {projects.map((project) => (
              <SelectItem key={project.projectId} value={project.projectId}>
                {project.project.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selectedProject ? (
          <p className="break-all font-mono text-[11px] text-muted-foreground">
            {selectedProject.projectId}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="agent-resources-host">
          {translate('auto.components.settings.AgentResourcesPane.host', 'Project host')}
        </Label>
        <Select
          value={selectedSetup?.id ?? ''}
          disabled={disabled || !selectedProject}
          onValueChange={(setupId) => {
            const setup = selectedProject?.setups.find((candidate) => candidate.id === setupId)
            if (setup) {
              onSetupChange(setup)
            }
          }}
        >
          <SelectTrigger id="agent-resources-host">
            <SelectValue
              placeholder={translate(
                'auto.components.settings.AgentResourcesPane.noHost',
                'No configured host'
              )}
            />
          </SelectTrigger>
          <SelectContent>
            {selectedProject?.setups.map((setup) => {
              const availability = setupAvailabilityById.get(setup.id)
              const available = Boolean(availability?.available && setup.repoId.trim())
              const unavailableLabel =
                availability && !availability.available
                  ? getAgentResourceUnavailableReasonLabel(availability.reason)
                  : !setup.repoId.trim()
                    ? translate(
                        'auto.components.settings.AgentResourcesPane.setupNotReady',
                        'Setup is not ready.'
                      )
                    : ''
              return (
                <SelectItem key={setup.id} value={setup.id} disabled={!available}>
                  {getExecutionHostLabel(setup.executionHostId ?? setup.hostId)} · {setup.path}
                  {unavailableLabel ? ` · ${unavailableLabel}` : ''}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>
        <p className="break-all font-mono text-[11px] text-muted-foreground">
          {repoPath ??
            translate(
              'auto.components.settings.AgentResourcesPane.hostUnavailable',
              'Set up this project on a ready host to inspect files.'
            )}
        </p>
      </div>
    </div>
  )
}
