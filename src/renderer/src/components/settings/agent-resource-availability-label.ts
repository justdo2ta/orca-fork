import type { AgentResourceSetupUnavailableReason } from '@/lib/agent-resource-setup-availability'
import { translate } from '@/i18n/i18n'

export function getAgentResourceUnavailableReasonLabel(
  reason: AgentResourceSetupUnavailableReason
): string {
  const labels: Record<AgentResourceSetupUnavailableReason, string> = {
    'setup-not-ready': translate(
      'auto.components.settings.AgentResourcesPane.setupNotReady',
      'Setup is not ready.'
    ),
    'runtime-unavailable': translate(
      'auto.components.settings.AgentResourcesPane.runtimeUnavailable',
      'The paired Orca runtime is disconnected.'
    ),
    'workspace-window-closed': translate(
      'auto.components.settings.AgentResourcesPane.workspaceWindowClosed',
      'Open the paired Orca workspace window first.'
    ),
    'ssh-unavailable': translate(
      'auto.components.settings.AgentResourcesPane.sshUnavailable',
      'The SSH target is disconnected.'
    ),
    'host-unavailable': translate(
      'auto.components.settings.AgentResourcesPane.hostConfigurationUnavailable',
      'The project host configuration is unavailable.'
    )
  }
  return labels[reason]
}
