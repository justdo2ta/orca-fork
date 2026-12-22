import { createHash, randomUUID } from 'node:crypto'
import {
  AgentTeamDraftSchema,
  type AgentTeam,
  type AgentTeamDraft,
  type TeamContext,
  type TeamInvocation,
  type TeamProvider,
  type TeamRun,
  type TeamSaveInput
} from '../../shared/agent-team-types'
import { createAgentTeamDraft, createTeamMember } from '../../shared/agent-team-draft'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import { TeamRepository } from './team-repository'
import { TeamExecutionService } from './team-execution-service'
import {
  buildTeamCatalogContext,
  isTeamAvailable,
  resolveTeamContext,
  validateTeamBindings
} from './team-scope-service'
import { resolveTeamInvocation } from './team-invocation-service'
import { buildTeamRecommendationPrompt, getTeamRecommendation } from './team-recommendation-service'
import { detectInstalledAgentsWithShellPathHydration } from '../preflight/agent-detection'

export class AgentTeamService {
  private readonly repository: TeamRepository
  private readonly execution: TeamExecutionService

  constructor(private readonly runtime: OrcaRuntimeService) {
    this.repository = new TeamRepository(runtime.getOrchestrationDb().db)
    this.execution = new TeamExecutionService(runtime, this.repository)
  }

  async list(context?: TeamContext) {
    const resolved = context ? await resolveTeamContext(this.runtime, context) : null
    const teams = this.repository
      .listTeams()
      .filter((team) => !resolved || isTeamAvailable(team, resolved))
    return { teams, ...(await buildTeamCatalogContext(this.runtime)) }
  }

  async save(input: TeamSaveInput): Promise<AgentTeam> {
    const draft = AgentTeamDraftSchema.parse(input.draft)
    await validateTeamBindings(this.runtime, draft)
    if (input.id && !this.repository.getTeam(input.id)) {
      throw new OrchestrationError('team_not_found', '팀을 찾을 수 없습니다.')
    }
    if (!input.id && input.expectedRevision !== 0) {
      throw new OrchestrationError('team_revision_conflict', '새 팀의 버전이 올바르지 않습니다.')
    }
    return this.repository.saveTeam(input.id ?? randomUUID(), input.expectedRevision, draft)
  }

  remove(id: string, expectedRevision: number): boolean {
    return this.repository.deleteTeam(id, expectedRevision)
  }

  async resolve(input: TeamInvocation) {
    const context = await resolveTeamContext(this.runtime, input.context)
    const available = this.repository.listTeams().filter((team) => isTeamAvailable(team, context))
    return resolveTeamInvocation(available, input.input, input.teamId)
  }

  async start(input: TeamInvocation & { requestKey: string }, caller: string): Promise<TeamRun> {
    const context = await resolveTeamContext(this.runtime, input.context)
    this.assertRunCreationOrigin(context)
    const resolution = await this.resolve(input)
    if (!resolution.team) {
      throw new OrchestrationError(
        `team_${resolution.resolution}`,
        resolution.reason ?? '실행할 팀을 선택하세요.'
      )
    }
    const requestKey = this.requestKey(caller, `start:${input.requestKey}`)
    const previous = this.repository.findRunByRequestKey(requestKey)
    if (previous) {
      if (
        previous.team.id !== resolution.team.id ||
        previous.objective !== input.input ||
        previous.context.sessionId !== context.sessionId ||
        previous.context.worktreeId !== context.worktreeId
      ) {
        throw new OrchestrationError(
          'team_request_conflict',
          '같은 요청 식별자로 다른 작업을 실행할 수 없습니다.'
        )
      }
      return previous
    }
    const run = this.newRun(resolution.team, context, input.input, requestKey)
    this.repository.saveRun(run)
    this.execution.start(run)
    return this.repository.getRun(run.id) ?? run
  }

  async runs(context?: TeamContext): Promise<TeamRun[]> {
    if (context) {
      await resolveTeamContext(this.runtime, context)
    }
    return this.repository
      .listRuns(context)
      .filter((run) => !run.executions.some((entry) => entry.phase === 'recommendation'))
  }

  async show(id: string) {
    const run = this.requireRun(id)
    return { run, ...getTeamRecommendation(run) }
  }

  async resume(id: string): Promise<TeamRun> {
    const run = this.requireRun(id)
    const context = await resolveTeamContext(this.runtime, run.context, true)
    const current = this.repository.getTeam(run.team.id)
    const recommendation = run.executions.some((entry) => entry.phase === 'recommendation')
    if (!recommendation && (!current || !isTeamAvailable(current, context))) {
      throw new OrchestrationError('team_scope_denied', '현재 세션에서 이 팀을 사용할 수 없습니다.')
    }
    if (run.stopRequested) {
      throw new OrchestrationError(
        'team_stopped',
        '중지를 요청한 작업입니다. 담당 AI의 상태를 확인하세요.'
      )
    }
    this.execution.start(run)
    return run
  }

  async stop(id: string): Promise<TeamRun> {
    return this.execution.stop(id)
  }

  async followup(
    id: string,
    memberId: string,
    input: string,
    requestKey: string,
    caller: string
  ): Promise<TeamRun> {
    const run = this.requireRun(id)
    const current = this.repository.getTeam(run.team.id)
    const context = await resolveTeamContext(this.runtime, run.context)
    if (!current || !isTeamAvailable(current, context)) {
      throw new OrchestrationError('team_scope_denied', '현재 세션에서 이 팀을 사용할 수 없습니다.')
    }
    const member = run.team.members.find((entry) => entry.memberId === memberId)
    if (
      !member ||
      !run.executions.some((entry) => entry.memberId === memberId && entry.status === 'completed')
    ) {
      throw new OrchestrationError(
        'team_member_unavailable',
        '실제 의견을 작성한 팀원을 선택하세요.'
      )
    }
    return this.execution.followup(
      id,
      memberId,
      input,
      this.requestKey(caller, `followup:${requestKey}`)
    )
  }

  async recommend(
    input: {
      context: TeamContext
      name: string
      purpose: string
      provider: TeamProvider
      draft?: AgentTeamDraft
      instruction?: string
      requestKey?: string
    },
    caller: string
  ): Promise<TeamRun> {
    const context = await resolveTeamContext(this.runtime, input.context, true)
    this.assertRunCreationOrigin(context)
    const draft =
      input.draft ??
      createAgentTeamDraft(input.name, input.purpose, [
        { target: { kind: 'project', projectId: context.projectId }, availability: 'allow' }
      ])
    const generator = createTeamMember(0, input.provider)
    const team: AgentTeam = {
      ...draft,
      name: input.name,
      purpose: input.purpose,
      members: [generator],
      id: `recommendation-${randomUUID()}`,
      revision: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
    const key = this.requestKey(caller, `recommend:${input.requestKey ?? randomUUID()}`)
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify([
          input.context,
          input.name,
          input.purpose,
          input.provider,
          input.draft ?? null,
          input.instruction ?? null
        ])
      )
      .digest('hex')
    const installed = await detectInstalledAgentsWithShellPathHydration()
    const previous = this.repository.findRunByRequestKey(key)
    if (previous) {
      if (previous.requestHash !== requestHash) {
        throw new OrchestrationError(
          'team_request_conflict',
          '같은 요청 식별자로 다른 추천을 요청할 수 없습니다.'
        )
      }
      return previous
    }
    const available = (['codex', 'claude', 'grok'] as const).filter((provider) =>
      installed.includes(provider)
    )
    const run = this.newRun(team, context, input.purpose, key)
    run.requestHash = requestHash
    run.executions = [
      {
        id: randomUUID(),
        memberId: generator.memberId,
        phase: 'recommendation',
        status: 'queued',
        terminalHandle: null,
        startedAt: null,
        completedAt: null,
        output: null,
        error: null,
        sourceMessageIds: [],
        operationId: '',
        prompt: buildTeamRecommendationPrompt(
          { ...draft, name: input.name, purpose: input.purpose },
          input.instruction,
          available
        )
      }
    ]
    this.repository.saveRun(run)
    this.execution.start(run)
    return this.repository.getRun(run.id) ?? run
  }

  private requireRun(id: string): TeamRun {
    const run = this.repository.getRun(id)
    if (!run) {
      throw new OrchestrationError('team_run_not_found', '팀 실행을 찾을 수 없습니다.')
    }
    return run
  }

  private assertRunCreationOrigin(context: TeamRun['context']): void {
    if (context.sessionId === 'settings') {
      return
    }
    const terminal = this.runtime.resolveTerminalPane(context.sessionId, context.worktreeId)
    let internalExecution: boolean
    try {
      internalExecution = this.repository.hasExecutionOrigin(
        context.worktreeId,
        context.sessionId,
        terminal.handle
      )
    } catch {
      throw new OrchestrationError(
        'team_origin_unverifiable',
        '호출 세션의 팀 실행 출처를 확인할 수 없습니다.'
      )
    }
    if (internalExecution) {
      throw new OrchestrationError(
        'team_recursive_invocation',
        '저장된 팀의 내부 작업자는 다른 저장 팀 실행을 시작할 수 없습니다.'
      )
    }
  }

  private requestKey(caller: string, key: string): string {
    return createHash('sha256').update(`${caller}\0${key}`).digest('hex')
  }

  private newRun(
    team: AgentTeam,
    context: TeamRun['context'],
    objective: string,
    requestKey: string
  ): TeamRun {
    const now = new Date().toISOString()
    return {
      id: randomUUID(),
      team,
      context,
      objective,
      status: 'queued',
      executions: [],
      createdAt: now,
      updatedAt: now,
      requestKey,
      error: null
    }
  }
}
