import {
  AGENT_TEAM_CAPABILITY,
  type AgentTeam,
  type AgentTeamDraft,
  type TeamCatalog,
  type TeamContext,
  type TeamInvocation,
  type TeamProvider,
  type TeamResolution,
  type TeamRun,
  type TeamSaveInput
} from '../../../shared/agent-team-types'
import type { RuntimeStatus } from '../../../shared/runtime-types'
import {
  callRuntimeRpc,
  runtimeEnvironmentSupportsCapability,
  type RuntimeClientTarget
} from './runtime-rpc-client'

export async function supportsAgentTeams(target: RuntimeClientTarget): Promise<boolean> {
  if (target.kind === 'environment') {
    return runtimeEnvironmentSupportsCapability(target.environmentId, AGENT_TEAM_CAPABILITY)
  }
  const status = await callRuntimeRpc<RuntimeStatus>(target, 'status.get')
  return status.capabilities?.includes(AGENT_TEAM_CAPABILITY) === true
}

export const listAgentTeams = (
  target: RuntimeClientTarget,
  context?: TeamContext | null
): Promise<TeamCatalog> =>
  callRuntimeRpc(target, 'agentOrchestration.teamListV3', context ? { context } : {})

export async function saveAgentTeam(
  target: RuntimeClientTarget,
  input: TeamSaveInput
): Promise<AgentTeam> {
  return (await callRuntimeRpc<{ team: AgentTeam }>(target, 'agentOrchestration.teamSaveV3', input))
    .team
}

export const deleteAgentTeam = (
  target: RuntimeClientTarget,
  team: AgentTeam
): Promise<{ deleted: boolean }> =>
  callRuntimeRpc(target, 'agentOrchestration.teamDeleteV3', {
    id: team.id,
    expectedRevision: team.revision
  })

export const resolveAgentTeam = (
  target: RuntimeClientTarget,
  input: TeamInvocation
): Promise<TeamResolution> => callRuntimeRpc(target, 'agentOrchestration.teamResolveV3', input)

export async function startAgentTeam(
  target: RuntimeClientTarget,
  input: TeamInvocation & { teamId: string; requestKey: string }
): Promise<TeamRun> {
  return (await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamStartV3', input))
    .run
}

export async function listAgentTeamRuns(
  target: RuntimeClientTarget,
  context: TeamContext
): Promise<TeamRun[]> {
  return (
    await callRuntimeRpc<{ runs: TeamRun[] }>(target, 'agentOrchestration.teamRunsV3', { context })
  ).runs
}

export async function showAgentTeamRun(target: RuntimeClientTarget, id: string): Promise<TeamRun> {
  return (await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamShowV3', { id }))
    .run
}

export function showAgentTeamRecommendation(
  target: RuntimeClientTarget,
  id: string
): Promise<{ run: TeamRun; recommendationDraft?: AgentTeamDraft; recommendationError?: string }> {
  return callRuntimeRpc(target, 'agentOrchestration.teamShowV3', { id })
}

export async function stopAgentTeamRun(target: RuntimeClientTarget, id: string): Promise<TeamRun> {
  return (await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamStopV3', { id }))
    .run
}

export async function followupAgentTeamRun(
  target: RuntimeClientTarget,
  input: { id: string; memberId: string; input: string; requestKey: string }
): Promise<TeamRun> {
  return (
    await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamFollowupV3', input)
  ).run
}

export async function recommendAgentTeam(
  target: RuntimeClientTarget,
  input: {
    context: TeamContext
    name: string
    purpose: string
    provider: TeamProvider
    draft?: AgentTeamDraft
    instruction?: string
    requestKey?: string
  }
): Promise<TeamRun> {
  return (
    await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamRecommendV3', input)
  ).run
}

export async function resumeAgentTeamRun(
  target: RuntimeClientTarget,
  id: string
): Promise<TeamRun> {
  return (await callRuntimeRpc<{ run: TeamRun }>(target, 'agentOrchestration.teamResumeV3', { id }))
    .run
}
