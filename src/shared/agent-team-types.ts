import { z } from 'zod'

export const AGENT_TEAM_CAPABILITY = 'orchestration.team-v3.v1'
export const TeamProviderSchema = z.enum(['codex', 'claude', 'grok'])
export type TeamProvider = z.infer<typeof TeamProviderSchema>
const Id = z.string().trim().min(1).max(512)

export const TeamPersonaSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(80),
  workStyle: z.string().trim().max(1_000),
  tone: z.string().trim().max(500),
  avatarKey: z.enum(['circle', 'square', 'diamond']).default('circle')
})
export const TeamMemberSchema = z.object({
  memberId: Id,
  provider: TeamProviderSchema,
  model: z.string().trim().max(200).default(''),
  kind: z.enum(['main', 'sub']),
  role: z.string().trim().min(1).max(2_000),
  instructions: z.string().max(4_000).default(''),
  required: z.boolean().default(true),
  persona: TeamPersonaSchema
})
export type TeamMember = z.infer<typeof TeamMemberSchema>

export const TeamBindingSchema = z.object({
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('global') }),
    z.object({ kind: z.literal('project'), projectId: Id }),
    z.object({ kind: z.literal('session'), worktreeId: Id, sessionId: Id })
  ]),
  availability: z.enum(['allow', 'deny'])
})
export type TeamBinding = z.infer<typeof TeamBindingSchema>
export const AgentTeamDraftSchema = z
  .object({
    schemaVersion: z.literal(3).default(3),
    name: z.string().trim().min(1).max(160),
    purpose: z.string().trim().min(1).max(2_000),
    aliases: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
    members: z.array(TeamMemberSchema).min(1).max(8),
    rules: z.string().max(8_000).default(''),
    workflow: z.object({
      strategy: z.enum(['sequential', 'parallel']),
      maxParallel: z.number().int().min(1).max(4)
    }),
    bindings: z.array(TeamBindingSchema).min(1).max(100)
  })
  .superRefine((team, ctx) => {
    if (team.members.filter((member) => member.kind === 'main').length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['members'],
        message: '팀장은 정확히 한 명이어야 합니다.'
      })
    }
    if (new Set(team.members.map((member) => member.memberId)).size !== team.members.length) {
      ctx.addIssue({ code: 'custom', path: ['members'], message: '팀원 식별자가 중복되었습니다.' })
    }
    const keys = team.bindings.map((binding) => JSON.stringify(binding.target))
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['bindings'],
        message: '같은 적용 대상은 한 번만 지정하세요.'
      })
    }
  })
export type AgentTeamDraft = z.infer<typeof AgentTeamDraftSchema>
export type AgentTeam = AgentTeamDraft & {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
}
export const TeamContextSchema = z.object({ worktreeId: Id, sessionId: Id })
export type TeamContext = z.infer<typeof TeamContextSchema>
export type ResolvedTeamContext = TeamContext & { projectId: string }

export type TeamExecutionStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'unverifiable'
export type TeamExecution = {
  id: string
  memberId: string
  phase: 'recommendation' | 'plan' | 'work' | 'summary' | 'followup'
  status: TeamExecutionStatus
  terminalHandle: string | null
  startedAt: string | null
  completedAt: string | null
  output: string | null
  error: string | null
  sourceMessageIds: string[]
  operationId: string
  executionPaneKey?: string
  prompt?: string
  requestInput?: string
  expectedCompletionToken?: string
  requestKey?: string
  providerSession?: {
    agent: TeamProvider
    id: string
    transcriptPath?: string
    processIncarnation: string
  }
}
export type TeamRun = {
  id: string
  team: AgentTeam
  context: ResolvedTeamContext
  objective: string
  status: TeamExecutionStatus
  executions: TeamExecution[]
  createdAt: string
  updatedAt: string
  requestKey: string
  requestHash?: string
  error: string | null
  stopRequested?: boolean
}
export type TeamSessionOption = {
  sessionId: string
  worktreeId: string
  projectId?: string
  title: string
}
export type TeamProjectOption = { projectId: string; name: string }
export type TeamCatalog = {
  teams: AgentTeam[]
  projects: TeamProjectOption[]
  sessions: TeamSessionOption[]
  providers: { provider: TeamProvider; available: boolean; reason?: string }[]
}
export type TeamSaveInput = {
  id?: string
  expectedRevision: number
  draft: AgentTeamDraft
}
export type TeamInvocation = {
  context: TeamContext
  input: string
  teamId?: string
}
export type TeamResolution = {
  resolution: 'matched' | 'ambiguous' | 'no_match' | 'blocked'
  candidates: AgentTeam[]
  team: AgentTeam | null
  reason?: string
}
