import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../../../shared/agent-team-draft'
import { ORCHESTRATION_CONTRACT_VERSION } from '../../../../shared/orchestration/orchestration-runtime-capabilities'
import { TeamRepository } from '../../../agent-teams/team-repository'
import { AgentTeamService } from '../../../agent-teams/team-service'
import { OrcaRuntimeService } from '../../orca-runtime'
import { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import type { RpcRequest } from '../core'
import { RpcDispatcher } from '../dispatcher'
import { AGENT_TEAM_METHODS } from './agent-teams'

const execution = vi.hoisted(() => ({
  start: vi.fn(),
  followup: vi.fn(),
  stop: vi.fn(),
  poll: vi.fn()
}))
vi.mock('../../../agent-teams/team-execution-service', () => ({
  TeamExecutionService: class {
    start = execution.start
    followup = execution.followup
    stop = execution.stop
    poll = execution.poll
  }
}))
vi.mock('../../../preflight/agent-detection', () => ({
  detectInstalledAgentsWithShellPathHydration: vi.fn().mockResolvedValue(['codex'])
}))

describe('agent team RPC contracts', () => {
  let database: OrchestrationDb
  let repository: TeamRepository
  let dispatcher: RpcDispatcher

  beforeEach(() => {
    vi.clearAllMocks()
    database = new OrchestrationDb(':memory:')
    repository = new TeamRepository(database.db)
    const runtime = new OrcaRuntimeService()
    runtime.setOrchestrationDb(database)
    vi.spyOn(runtime, 'listRepos').mockReturnValue([])
    dispatcher = new RpcDispatcher({ runtime, methods: AGENT_TEAM_METHODS })
  })

  afterEach(() => {
    database.close()
    vi.restoreAllMocks()
  })

  function request(method: string, params: unknown = {}): RpcRequest {
    return {
      id: 'rpc-a',
      authToken: 'caller-token',
      method,
      params,
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: 'mutation-a'
    }
  }

  it.each([undefined, { worktreeId: 'folder-a', sessionId: 'tab:leaf' }])(
    'forwards optional list context to the service: %s',
    async (context) => {
      const catalog = { teams: [], projects: [], sessions: [], providers: [] }
      const list = vi.spyOn(AgentTeamService.prototype, 'list').mockResolvedValue(catalog)
      const response = await dispatcher.dispatch({
        ...request('agentOrchestration.teamListV3', context ? { context } : {}),
        orchestrationContractVersion: undefined,
        orchestrationRequestId: undefined
      })
      expect(response).toMatchObject({ ok: true, result: catalog })
      expect(list).toHaveBeenCalledWith(context)
      expect(execution.start).not.toHaveBeenCalled()
    }
  )

  it.each([
    'agentOrchestration.teamSaveV3',
    'agentOrchestration.teamDeleteV3',
    'agentOrchestration.teamStartV3',
    'agentOrchestration.teamResumeV3',
    'agentOrchestration.teamStopV3',
    'agentOrchestration.teamFollowupV3',
    'agentOrchestration.teamRecommendV3'
  ])('fences %s before input parsing and execution effects', async (method) => {
    const response = await dispatcher.dispatch({
      ...request(method),
      orchestrationContractVersion: undefined
    })
    expect(response).toMatchObject({
      ok: false,
      error: {
        code: 'orchestration_migration_required',
        data: { effectsApplied: false }
      }
    })
    expect(repository.listTeams()).toEqual([])
    expect(execution.start).not.toHaveBeenCalled()
    expect(execution.stop).not.toHaveBeenCalled()
    expect(execution.followup).not.toHaveBeenCalled()
  })

  it('durably replays a saved team without creating another copy', async () => {
    const input = request('agentOrchestration.teamSaveV3', {
      expectedRevision: 0,
      draft: createAgentTeamDraft('백엔드 QA팀', 'API 검수')
    })
    const first = await dispatcher.dispatch(input)
    const retry = await dispatcher.dispatch({ ...input, id: 'rpc-b' })

    expect(first).toMatchObject({
      ok: true,
      result: { team: { revision: 1 }, mutation: { replayed: false } }
    })
    expect(retry).toMatchObject({
      ok: true,
      result: { team: { revision: 1 }, mutation: { replayed: true } }
    })
    expect(repository.listTeams()).toHaveLength(1)
  })

  it('returns method_not_found for an older host without team methods', async () => {
    const runtime = new OrcaRuntimeService()
    runtime.setOrchestrationDb(database)
    const olderDispatcher = new RpcDispatcher({ runtime, methods: [] })
    expect(await olderDispatcher.dispatch(request('agentOrchestration.teamListV3'))).toMatchObject({
      ok: false,
      error: { code: 'method_not_found' }
    })
  })

  it('rejects a changed team payload under the same mutation request ID', async () => {
    const draft = createAgentTeamDraft('QA팀', 'API 검수')
    const first = await dispatcher.dispatch(
      request('agentOrchestration.teamSaveV3', {
        expectedRevision: 0,
        draft
      })
    )
    const changed = await dispatcher.dispatch(
      request('agentOrchestration.teamSaveV3', {
        expectedRevision: 0,
        draft: { ...draft, name: '다른 팀' }
      })
    )
    expect(first).toMatchObject({ ok: true })
    expect(changed).toMatchObject({ ok: false, error: { code: 'request_mismatch' } })
    expect(repository.listTeams().map((team) => team.name)).toEqual(['QA팀'])
  })

  it('keeps showing saved run state read-only without a mutation contract', async () => {
    const team = repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수'))
    const run = {
      id: 'run-a',
      team,
      context: { worktreeId: 'folder', sessionId: 'tab:leaf', projectId: 'repo:folder' },
      objective: '검수',
      status: 'queued' as const,
      executions: [],
      createdAt: '2026-09-07T01:00:00.000Z',
      updatedAt: '2026-09-07T01:00:00.000Z',
      requestKey: 'run-key',
      error: null
    }
    repository.saveRun(run)
    execution.poll.mockResolvedValue(run)
    const response = await dispatcher.dispatch({
      ...request('agentOrchestration.teamShowV3', { id: run.id }),
      orchestrationContractVersion: undefined,
      orchestrationRequestId: undefined
    })
    expect(response).toMatchObject({ ok: true, result: { run } })
    expect(execution.poll).not.toHaveBeenCalled()
    expect(execution.start).not.toHaveBeenCalled()
    expect(repository.getRun(run.id)).toEqual(run)
  })
})
