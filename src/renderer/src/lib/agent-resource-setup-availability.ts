import type { ProjectHostSetup } from '../../../shared/project/project-types'
import { parseExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { AppState } from '@/store/types'
import { runtimeHostConnectionState } from '../../../shared/remote-runtime/host-status/runtime-host-connection-state'

export type AgentResourceSetupUnavailableReason =
  | 'setup-not-ready'
  | 'runtime-unavailable'
  | 'workspace-window-closed'
  | 'ssh-unavailable'
  | 'host-unavailable'

export type AgentResourceSetupAvailability =
  | { available: true }
  | { available: false; reason: AgentResourceSetupUnavailableReason }

type AvailabilityState = Pick<
  AppState,
  'runtimeStatusByEnvironmentId' | 'sshConnectionStates' | 'sshStateByEnvironment'
>

export function getAgentResourceSetupRuntimeOwnerEnvironmentId(
  setup: Pick<ProjectHostSetup, 'hostId' | 'executionHostId' | 'runtimeOwnerEnvironmentId'>
): string | null {
  const explicitOwner = setup.runtimeOwnerEnvironmentId?.trim()
  if (explicitOwner) {
    return explicitOwner
  }
  const transportHost = parseExecutionHostId(setup.hostId)
  if (transportHost?.kind === 'runtime') {
    return transportHost.environmentId
  }
  const executionHost = parseExecutionHostId(setup.executionHostId ?? setup.hostId)
  return executionHost?.kind === 'runtime' ? executionHost.environmentId : null
}

export function getAgentResourceSetupAvailability(
  setup: ProjectHostSetup,
  state: AvailabilityState
): AgentResourceSetupAvailability {
  if (setup.setupState !== 'ready') {
    return { available: false, reason: 'setup-not-ready' }
  }
  const runtimeEnvironmentId = getAgentResourceSetupRuntimeOwnerEnvironmentId(setup)
  if (runtimeEnvironmentId) {
    const runtimeStatus = state.runtimeStatusByEnvironmentId.get(runtimeEnvironmentId)
    const runtimeState = runtimeHostConnectionState({
      hasStatusEntry: state.runtimeStatusByEnvironmentId.has(runtimeEnvironmentId),
      status: runtimeStatus?.status
    })
    if (runtimeState === 'workspace-window-closed') {
      return { available: false, reason: 'workspace-window-closed' }
    }
    if (runtimeState !== 'connected') {
      return { available: false, reason: 'runtime-unavailable' }
    }
  }
  const executionHost = parseExecutionHostId(setup.executionHostId ?? setup.hostId)
  if (!executionHost) {
    return { available: false, reason: 'host-unavailable' }
  }
  if (executionHost.kind === 'ssh') {
    const sshStatus = runtimeEnvironmentId
      ? state.sshStateByEnvironment
          .get(runtimeEnvironmentId)
          ?.connectionStates.get(executionHost.targetId)?.status
      : state.sshConnectionStates.get(executionHost.targetId)?.status
    if (sshStatus !== 'connected') {
      return { available: false, reason: 'ssh-unavailable' }
    }
  }
  return { available: true }
}
