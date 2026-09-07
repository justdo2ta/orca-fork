import { z } from 'zod'
import {
  AgentTeamDraftSchema,
  TeamContextSchema,
  TeamProviderSchema
} from '../../../../shared/agent-team-types'
import { AgentTeamService } from '../../../agent-teams/team-service'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { defineMethod, type RpcContext, type RpcMethod } from '../core'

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
const Id = z.string().trim().min(1).max(512)
const Input = z.string().trim().min(1).max(20_000)
const Invocation = z.object({ context: TeamContextSchema, input: Input, teamId: Id.optional() })
const RunId = z.object({ id: Id })

export const AGENT_TEAM_METHODS: RpcMethod[] = [
  defineMethod({
    name: 'agentOrchestration.teamListV3',
    params: z.object({ context: TeamContextSchema.optional() }),
    handler: (input, { runtime }) => service(runtime).list(input.context)
  }),
  defineMethod({
    name: 'agentOrchestration.teamSaveV3',
    params: z.object({
      id: Id.optional(),
      expectedRevision: z.number().int().nonnegative(),
      draft: AgentTeamDraftSchema
    }),
    handler: async (input, { runtime }) => ({ team: await service(runtime).save(input) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamDeleteV3',
    params: z.object({ id: Id, expectedRevision: z.number().int().positive() }),
    handler: (input, { runtime }) => ({
      deleted: service(runtime).remove(input.id, input.expectedRevision)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.teamResolveV3',
    params: Invocation,
    handler: (input, { runtime }) => service(runtime).resolve(input)
  }),
  defineMethod({
    name: 'agentOrchestration.teamStartV3',
    params: Invocation.extend({ requestKey: Id }),
    handler: async (input, context) => ({
      run: await service(context.runtime).start(input, caller(context))
    })
  }),
  defineMethod({
    name: 'agentOrchestration.teamRunsV3',
    params: z.object({ context: TeamContextSchema.optional() }),
    handler: async (input, { runtime }) => ({ runs: await service(runtime).runs(input.context) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamShowV3',
    params: RunId,
    handler: (input, { runtime }) => service(runtime).show(input.id)
  }),
  defineMethod({
    name: 'agentOrchestration.teamResumeV3',
    params: RunId,
    handler: async (input, { runtime }) => ({ run: await service(runtime).resume(input.id) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamStopV3',
    params: RunId,
    handler: async (input, { runtime }) => ({ run: await service(runtime).stop(input.id) })
  }),
  defineMethod({
    name: 'agentOrchestration.teamFollowupV3',
    params: z.object({ id: Id, memberId: Id, input: Input, requestKey: Id }),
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
    params: z.object({
      context: TeamContextSchema,
      name: z.string().trim().min(1).max(160),
      purpose: z.string().trim().min(1).max(2_000),
      provider: TeamProviderSchema,
      draft: AgentTeamDraftSchema.optional(),
      instruction: z.string().max(4_000).optional(),
      requestKey: Id.optional()
    }),
    handler: async (input, context) => ({
      run: await service(context.runtime).recommend(input, caller(context))
    })
  })
]
