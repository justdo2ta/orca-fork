import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../shared/agent-team-draft'
import { AgentTeamDraftSchema } from '../../shared/agent-team-types'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { createTeamTablesSql } from '../runtime/orchestration/db/schema/create-team-tables-sql'
import Database from '../sqlite/sync-database'
import { TeamRepository } from './team-repository'
import { AgentTeamService } from './team-service'
import { isTeamAvailable } from './team-scope-service'
import { getTeamRecommendation } from './team-recommendation-service'

const execution = vi.hoisted(() => ({
  start: vi.fn(),
  followup: vi.fn(),
  stop: vi.fn(),
  poll: vi.fn()
}))
vi.mock('./team-execution-service', () => ({
  TeamExecutionService: class {
    start = execution.start
    followup = execution.followup
    stop = execution.stop
    poll = execution.poll
  }
}))
vi.mock('../preflight/agent-detection', () => ({
  detectInstalledAgentsWithShellPathHydration: vi.fn().mockResolvedValue(['codex'])
}))

const context = { worktreeId: 'folder-a', sessionId: 'tab:leaf' }
const resolvedContext = { ...context, projectId: 'repo:folder-project' }
const projectBinding = {
  target: { kind: 'project' as const, projectId: resolvedContext.projectId },
  availability: 'allow' as const
}

describe('AgentTeamService', () => {
  let db: Database.Database
  let repository: TeamRepository
  let service: AgentTeamService
  let runtime: OrcaRuntimeService

  beforeEach(() => {
    vi.clearAllMocks()
    db = new Database(':memory:')
    db.exec(createTeamTablesSql())
    repository = new TeamRepository(db)
    runtime = {
      getOrchestrationDb: () => ({ db }),
      listRepos: () => [
        {
          id: 'folder-project',
          kind: 'folder',
          path: '/workspace',
          displayName: 'Folder',
          addedAt: 1
        }
      ],
      showManagedTerminalWorkspace: vi
        .fn()
        .mockResolvedValue({ id: context.worktreeId, repoId: 'folder-project', kind: 'folder' }),
      resolveTerminalPane: vi
        .fn()
        .mockReturnValue({ handle: 'term-user', worktreeId: context.worktreeId }),
      listTerminals: vi.fn().mockResolvedValue({ terminals: [] })
    } as unknown as OrcaRuntimeService
    service = new AgentTeamService(runtime)
  })

  afterEach(() => db.close())

  async function saveTeam() {
    return service.save({
      expectedRevision: 0,
      draft: createAgentTeamDraft('백엔드 QA팀', 'API 검수', [projectBinding])
    })
  }

  it('lists every team in settings and only available teams for a verified session', async () => {
    const global = repository.saveTeam('global', 0, createAgentTeamDraft('전체 팀', '검수'))
    repository.saveTeam(
      'project-denied',
      0,
      createAgentTeamDraft('프로젝트 제외 팀', '검수', [
        { target: { kind: 'global' }, availability: 'allow' },
        { ...projectBinding, availability: 'deny' }
      ])
    )
    const session = repository.saveTeam(
      'session-allowed',
      0,
      createAgentTeamDraft('이 세션 팀', '검수', [
        { ...projectBinding, availability: 'deny' },
        { target: { kind: 'session', ...context }, availability: 'allow' }
      ])
    )
    repository.saveTeam(
      'another-session',
      0,
      createAgentTeamDraft('다른 세션 팀', '검수', [
        {
          target: { kind: 'session', ...context, sessionId: 'another:leaf' },
          availability: 'allow'
        }
      ])
    )

    expect((await service.list()).teams).toHaveLength(4)
    expect(runtime.resolveTerminalPane).not.toHaveBeenCalled()
    const scoped = await service.list(context)
    expect(new Set(scoped.teams.map((team) => team.id))).toEqual(new Set([global.id, session.id]))
    expect(runtime.resolveTerminalPane).toHaveBeenCalledWith(context.sessionId, context.worktreeId)
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('does not fall back to the unrestricted catalog when session validation fails', async () => {
    await saveTeam()
    vi.mocked(runtime.resolveTerminalPane).mockImplementation(() => {
      throw new Error('terminal_not_found')
    })
    await expect(service.list(context)).rejects.toThrow('terminal_not_found')
  })

  it('validates the team structure and projects before persisting', async () => {
    const draft = createAgentTeamDraft('백엔드 QA팀', '검수', [projectBinding])
    draft.members[1]!.kind = 'main'
    await expect(service.save({ expectedRevision: 0, draft })).rejects.toThrow()
    draft.members[1]!.kind = 'sub'
    draft.bindings = [{ target: { kind: 'project', projectId: 'missing' }, availability: 'allow' }]
    await expect(service.save({ expectedRevision: 0, draft })).rejects.toMatchObject({
      code: 'team_project_missing'
    })
    expect(repository.listTeams()).toEqual([])
  })

  it('keeps a folder workspace project identity and starts a request only once', async () => {
    const team = await saveTeam()
    const input = { context, input: 'API 검수', teamId: team.id, requestKey: 'request-a' }
    const [first, retry] = await Promise.all([
      service.start(input, 'caller-a'),
      service.start(input, 'caller-a')
    ])

    expect(first.id).toBe(retry.id)
    expect(first.context).toEqual(resolvedContext)
    expect(execution.start).toHaveBeenCalledTimes(1)
  })

  it('blocks a saved-team pane before a nested start or recommendation after restart', async () => {
    const team = await saveTeam()
    const otherTeam = await saveTeam()
    const run = await service.start(
      { context, input: 'API 검수', teamId: team.id, requestKey: 'initial' },
      'caller-a'
    )
    const executionPaneKey = 'team-tab:11111111-1111-4111-8111-111111111111'
    run.executions.push({
      id: 'internal-plan',
      memberId: team.members[0]!.memberId,
      phase: 'plan',
      status: 'running',
      terminalHandle: 'term-original',
      executionPaneKey,
      startedAt: run.createdAt,
      completedAt: null,
      output: null,
      error: null,
      sourceMessageIds: [],
      operationId: 'operation-plan'
    })
    repository.saveRun(run)
    vi.mocked(runtime.resolveTerminalPane).mockImplementation((paneKey) => ({
      handle: paneKey === executionPaneKey ? 'term-reminted' : 'term-user',
      tabId: 'team-tab',
      leafId: '11111111-1111-4111-8111-111111111111',
      ptyId: 'pty-team',
      worktreeId: context.worktreeId
    }))
    execution.start.mockClear()
    const restarted = new AgentTeamService(runtime)

    await expect(
      restarted.start(
        {
          context: { ...context, sessionId: executionPaneKey },
          input: '다른 팀으로 검수',
          teamId: otherTeam.id,
          requestKey: 'nested'
        },
        'caller-b'
      )
    ).rejects.toMatchObject({ code: 'team_recursive_invocation' })
    await expect(
      restarted.recommend(
        {
          context: { ...context, sessionId: executionPaneKey },
          name: '새 QA팀',
          purpose: '검수',
          provider: 'codex',
          requestKey: 'nested-recommendation'
        },
        'caller-b'
      )
    ).rejects.toMatchObject({ code: 'team_recursive_invocation' })
    expect(repository.listRuns()).toHaveLength(1)
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('blocks legacy team executions by terminal handle without changing idempotency', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, input: 'API 검수', teamId: team.id, requestKey: 'initial' },
      'caller-a'
    )
    run.executions.push({
      id: 'legacy-plan',
      memberId: team.members[0]!.memberId,
      phase: 'plan',
      status: 'running',
      terminalHandle: 'term-legacy',
      startedAt: run.createdAt,
      completedAt: null,
      output: null,
      error: null,
      sourceMessageIds: [],
      operationId: 'operation-legacy'
    })
    repository.saveRun(run)
    vi.mocked(runtime.resolveTerminalPane).mockReturnValue({
      handle: 'term-legacy',
      worktreeId: context.worktreeId
    } as never)
    execution.start.mockClear()

    await expect(
      service.start(
        {
          context: { ...context, sessionId: 'legacy-tab:legacy-leaf' },
          input: '다시 검수',
          teamId: team.id,
          requestKey: 'nested'
        },
        'caller-b'
      )
    ).rejects.toMatchObject({ code: 'team_recursive_invocation' })
    expect(repository.listRuns()).toHaveLength(1)
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('fails closed when stored execution origins cannot be inspected', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, input: 'API 검수', teamId: team.id, requestKey: 'initial' },
      'caller-a'
    )
    db.prepare('UPDATE orchestration_team_runs_v3 SET run_json = ? WHERE id = ?').run(
      '{invalid-json',
      run.id
    )
    execution.start.mockClear()

    await expect(
      service.start(
        { context, input: '다시 검수', teamId: team.id, requestKey: 'nested' },
        'caller-b'
      )
    ).rejects.toMatchObject({ code: 'team_origin_unverifiable' })
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('isolates request keys by authenticated caller and rejects changed payloads', async () => {
    const team = await saveTeam()
    const input = { context, input: 'API 검수', teamId: team.id, requestKey: 'request-a' }
    const first = await service.start(input, 'caller-a')
    const second = await service.start(input, 'caller-b')

    expect(first.id).not.toBe(second.id)
    await expect(service.start({ ...input, input: 'DB 검수' }, 'caller-a')).rejects.toMatchObject({
      code: 'team_request_conflict'
    })
    expect(execution.start).toHaveBeenCalledTimes(2)
  })

  it('rejects session impersonation before launching an execution', async () => {
    const team = await saveTeam()
    vi.mocked(runtime.resolveTerminalPane).mockImplementation(() => {
      throw new Error('terminal_not_found')
    })
    await expect(
      service.start({ context, teamId: team.id, input: '검수', requestKey: 'invalid' }, 'caller')
    ).rejects.toThrow('terminal_not_found')
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('rechecks the current scope before an explicit selection or followup', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, teamId: team.id, input: '검수', requestKey: 'initial' },
      'caller'
    )
    repository.saveTeam(team.id, team.revision, {
      ...team,
      bindings: [{ ...projectBinding, availability: 'deny' }]
    })

    await expect(
      service.start({ context, teamId: team.id, input: '검수', requestKey: 'later' }, 'caller')
    ).rejects.toMatchObject({ code: 'team_blocked' })
    await expect(
      service.followup(run.id, team.members[1]!.memberId, '추가 설명', 'followup', 'caller')
    ).rejects.toMatchObject({ code: 'team_scope_denied' })
    expect(execution.followup).not.toHaveBeenCalled()
  })

  it('allows followups only to members with completed actual execution', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, teamId: team.id, input: '검수', requestKey: 'initial' },
      'caller'
    )
    const memberId = team.members[1]!.memberId
    await expect(
      service.followup(run.id, memberId, '추가 설명', 'followup', 'caller')
    ).rejects.toMatchObject({ code: 'team_member_unavailable' })
    run.executions.push({
      id: 'actual',
      memberId,
      phase: 'work',
      status: 'completed',
      terminalHandle: 'worker',
      startedAt: run.createdAt,
      completedAt: run.createdAt,
      output: '의견',
      error: null,
      sourceMessageIds: ['message'],
      operationId: 'operation'
    })
    repository.saveRun(run)
    execution.followup.mockResolvedValue(run)

    await expect(
      service.followup(run.id, memberId, '추가 설명', 'followup', 'caller')
    ).resolves.toEqual(run)
    expect(execution.followup).toHaveBeenCalledWith(
      run.id,
      memberId,
      '추가 설명',
      expect.any(String)
    )
  })

  it('resumes an existing run without replacing its identity or original team snapshot', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, teamId: team.id, input: '검수', requestKey: 'initial' },
      'caller'
    )
    run.status = 'unverifiable'
    repository.saveRun(run)
    repository.saveTeam(team.id, team.revision, { ...team, name: '새 팀 이름' })
    execution.start.mockClear()

    expect(await service.resume(run.id)).toEqual(run)
    expect(execution.start).toHaveBeenCalledWith(run)
    expect(repository.listRuns()).toHaveLength(1)
  })

  it('does not resume an explicitly stopped run or a run outside the current scope', async () => {
    const team = await saveTeam()
    const run = await service.start(
      { context, teamId: team.id, input: '검수', requestKey: 'initial' },
      'caller'
    )
    execution.start.mockClear()
    run.stopRequested = true
    repository.saveRun(run)
    await expect(service.resume(run.id)).rejects.toMatchObject({ code: 'team_stopped' })
    run.stopRequested = false
    repository.saveRun(run)
    repository.saveTeam(team.id, team.revision, {
      ...team,
      bindings: [{ ...projectBinding, availability: 'deny' }]
    })
    await expect(service.resume(run.id)).rejects.toMatchObject({ code: 'team_scope_denied' })
    expect(execution.start).not.toHaveBeenCalled()
  })

  it('isolates recommendation keys from normal task keys', async () => {
    const team = await saveTeam()
    const task = await service.start(
      { context, teamId: team.id, input: '검수', requestKey: 'shared-key' },
      'caller'
    )
    const recommendation = await service.recommend(
      { context, name: 'QA팀', purpose: '검수', provider: 'codex', requestKey: 'shared-key' },
      'caller'
    )
    expect(task.id).not.toBe(recommendation.id)
    expect(recommendation.executions[0]?.phase).toBe('recommendation')
    expect(execution.start).toHaveBeenCalledTimes(2)
  })

  it('rejects changed recommendation requests but replays an exact retry', async () => {
    const input = {
      context,
      name: 'QA팀',
      purpose: '검수',
      provider: 'codex' as const,
      requestKey: 'recommendation'
    }
    const [first, retry] = await Promise.all([
      service.recommend(input, 'caller'),
      service.recommend(input, 'caller')
    ])
    expect(first.id).toBe(retry.id)
    expect(execution.start).toHaveBeenCalledTimes(1)
    await expect(
      service.recommend({ ...input, instruction: '팀장은 클로드' }, 'caller')
    ).rejects.toMatchObject({ code: 'team_request_conflict' })
  })

  it('preserves name, purpose, and allowed scope when AI returns a wider recommendation', async () => {
    const run = await service.recommend(
      { context, name: 'QA팀', purpose: '검수', provider: 'codex' },
      'caller'
    )
    const generated = createAgentTeamDraft('변조된 이름', '다른 목적')
    run.executions[0]!.status = 'completed'
    run.executions[0]!.output = JSON.stringify(generated)

    const result = getTeamRecommendation(run).recommendationDraft
    expect(result).toMatchObject({ name: 'QA팀', purpose: '검수', bindings: [projectBinding] })
    expect(result?.members).toEqual(generated.members)
    expect(await service.runs(context)).toEqual([])
  })

  it('keeps malformed AI output as a recoverable recommendation error', async () => {
    const run = await service.recommend(
      { context, name: 'QA팀', purpose: '검수', provider: 'codex' },
      'caller'
    )
    run.executions[0]!.status = 'completed'
    run.executions[0]!.output = '{"members": []}'
    expect(getTeamRecommendation(run)).toEqual({ recommendationError: expect.any(String) })
    run.executions[0]!.status = 'running'
    expect(getTeamRecommendation(run)).toEqual({})
  })
})

describe('agent team scope inheritance', () => {
  it('applies the narrowest binding independent of ordering', () => {
    const bindings = [
      { target: { kind: 'global' as const }, availability: 'allow' as const },
      { ...projectBinding, availability: 'deny' as const },
      { target: { kind: 'session' as const, ...context }, availability: 'allow' as const }
    ]
    const draft = createAgentTeamDraft('QA팀', '검수', bindings)

    expect(isTeamAvailable(draft, resolvedContext)).toBe(true)
    expect(isTeamAvailable({ ...draft, bindings: bindings.toReversed() }, resolvedContext)).toBe(
      true
    )
    expect(isTeamAvailable(draft, { ...resolvedContext, sessionId: 'other:leaf' })).toBe(false)
    expect(
      isTeamAvailable(draft, {
        ...resolvedContext,
        projectId: 'other-project',
        worktreeId: 'other-folder'
      })
    ).toBe(true)
  })

  it('defaults to unavailable and never shares a pane binding across workspaces', () => {
    const draft = createAgentTeamDraft('QA팀', '검수', [
      { target: { kind: 'session', ...context }, availability: 'allow' }
    ])
    expect(isTeamAvailable(draft, { ...resolvedContext, worktreeId: 'other-folder' })).toBe(false)
    expect(isTeamAvailable(draft, resolvedContext)).toBe(true)
  })

  it('rejects competing declarations for the same target', () => {
    const draft = createAgentTeamDraft('QA팀', '검수', [
      projectBinding,
      { ...projectBinding, availability: 'deny' }
    ])
    expect(AgentTeamDraftSchema.safeParse(draft).success).toBe(false)
  })
})
