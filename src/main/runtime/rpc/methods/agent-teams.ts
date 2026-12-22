import {
  TeamDeleteParams,
  TeamFollowupParams,
  TeamListParams,
  TeamRecommendParams,
  TeamResolveParams,
  TeamRunListParams,
  TeamRunParams,
  TeamSaveParams,
  TeamStartParams
} from '../../../../shared/rpc-contract/orchestration/agent-teams-params'
import { AgentTeamService } from '../../../agent-teams/team-service'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { defineMethod, type RpcContext } from '../core'

const services = new WeakMap<OrcaRuntimeService, AgentTeamService>()
function service(runtime: OrcaRuntimeService): AgentTeamService {
  let current = services.get(runtime)
  if (!current) {
    current = new AgentTeamService(runtime)
    services.set(runtime, current)
  }
  return current
}
function caller(context: RpcContext): string {
  return (
    context.authenticatedCallerFingerprint ??
    context.orchestrationMutation?.callerFingerprint ??
    context.clientId ??
    'local'
  )
}

export const AGENT_TEAM_METHODS = [
  defineMethod({
    name: 'agentOrchestration.teamListV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamListParams,
    handler: (input, { runtime }) => service(runtime).list(input.context)
  }),
  defineMethod({
    name: 'agentOrchestration.teamSaveV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamSaveParams,
    handler: async (input, { runtime }) => ({ team: await service(runtime).save(input) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamDeleteV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamDeleteParams,
    handler: (input, { runtime }) => ({
      deleted: service(runtime).remove(input.id, input.expectedRevision)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.teamResolveV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamResolveParams,
    handler: (input, { runtime }) => service(runtime).resolve(input)
  }),
  defineMethod({
    name: 'agentOrchestration.teamStartV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamStartParams,
    handler: async (input, context) => ({
      run: await service(context.runtime).start(input, caller(context))
    })
  }),
  defineMethod({
    name: 'agentOrchestration.teamRunsV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamRunListParams,
    handler: async (input, { runtime }) => ({ runs: await service(runtime).runs(input.context) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamShowV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamRunParams,
    handler: (input, { runtime }) => service(runtime).show(input.id)
  }),
  defineMethod({
    name: 'agentOrchestration.teamResumeV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamRunParams,
    handler: async (input, { runtime }) => ({ run: await service(runtime).resume(input.id) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamStopV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamRunParams,
    handler: async (input, { runtime }) => ({ run: await service(runtime).stop(input.id) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamFollowupV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamFollowupParams,
    handler: async (input, context) => ({
      run: await service(context.runtime).followup(
        input.id,
        input.memberId,
        input.input,
        input.requestKey,
        caller(context)
      )
    })
  }),
  defineMethod({
    name: 'agentOrchestration.teamRecommendV3',
    permission: 'workspace',
    share: 'not-shared',
    params: TeamRecommendParams,
    handler: async (input, context) => ({
      run: await service(context.runtime).recommend(input, caller(context))
    })
  })
] as const
