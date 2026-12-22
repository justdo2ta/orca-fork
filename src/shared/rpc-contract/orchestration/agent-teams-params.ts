import { z } from 'zod'
import { AgentTeamDraftSchema, TeamContextSchema, TeamProviderSchema } from '../../agent-team-types'

const Id = z.string().trim().min(1).max(512)
const TeamInput = z.string().trim().min(1).max(20_000)

export const TeamListParams = z.object({ context: TeamContextSchema.optional() })
export const TeamSaveParams = z.object({
  id: Id.optional(),
  expectedRevision: z.number().int().nonnegative(),
  draft: AgentTeamDraftSchema
})
export const TeamDeleteParams = z.object({
  id: Id,
  expectedRevision: z.number().int().positive()
})
export const TeamResolveParams = z.object({
  context: TeamContextSchema,
  input: TeamInput,
  teamId: Id.optional()
})
export const TeamStartParams = TeamResolveParams.extend({ requestKey: Id })
export const TeamRunListParams = z.object({ context: TeamContextSchema.optional() })
export const TeamRunParams = z.object({ id: Id })
export const TeamFollowupParams = z.object({
  id: Id,
  memberId: Id,
  input: TeamInput,
  requestKey: Id
})
export const TeamRecommendParams = z.object({
  context: TeamContextSchema,
  name: z.string().trim().min(1).max(160),
  purpose: z.string().trim().min(1).max(2_000),
  provider: TeamProviderSchema,
  draft: AgentTeamDraftSchema.optional(),
  instruction: z.string().max(4_000).optional(),
  requestKey: Id.optional()
})
