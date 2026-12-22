import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamExecution, TeamRun } from '../../shared/agent-team-types'
import type { NativeChatMessage } from '../../shared/native-chat/native-chat-types'
import { TeamExecutionService, type TeamExecutionRuntime } from './team-execution-service'
import { teamResultMarkers } from './team-execution-prompt'

function initialRun(): TeamRun {
  const main = {
    memberId: 'main',
    provider: 'claude' as const,
    model: '',
    kind: 'main' as const,
    role: '검수 총괄',
    instructions: '',
    required: true,
    persona: {
      displayName: '서지윤',
      title: 'QA 팀장',
      workStyle: '근거 중심',
      tone: '차분함',
      avatarKey: 'circle' as const
    }
  }
  return {
    id: 'run-1',
    context: { worktreeId: 'work-1', sessionId: 'pane-1', projectId: 'project-1' },
    objective: 'API를 검토해 줘',
    status: 'queued',
    executions: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    requestKey: 'request-1',
    error: null,
    team: {
      schemaVersion: 3,
      id: 'team-1',
      revision: 1,
      name: '백엔드 QA팀',
      purpose: '검수',
      aliases: [],
      members: [
        main,
        ...['db', 'api'].map((memberId) => ({
          ...main,
          memberId,
          provider: 'codex' as const,
          kind: 'sub' as const,
          persona: { ...main.persona, displayName: memberId, title: 'QA 선임' }
        }))
      ],
      rules: '파일을 변경하지 마세요.',
      workflow: { strategy: 'parallel', maxParallel: 2 },
      bindings: [{ target: { kind: 'global' }, availability: 'allow' }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  }
}

function authored(
  execution: TeamExecution,
  role: NativeChatMessage['role'] = 'assistant'
): NativeChatMessage[] {
  const { begin, end } = teamResultMarkers(execution.expectedCompletionToken!)
  return [
    {
      id: `message-${execution.id}`,
      role,
      source: 'transcript',
      timestamp: Date.now(),
      blocks: [{ type: 'text', text: `${begin}\n${execution.memberId} 실제 결과\n${end}` }]
    }
  ]
}

function harness(run = initialRun()) {
  const runs = new Map([[run.id, structuredClone(run)]])
  const repository = {
    getRun: (id: string) => {
      const value = runs.get(id)
      return value ? structuredClone(value) : undefined
    },
    saveRun: (value: TeamRun) => {
      runs.set(value.id, structuredClone(value))
    }
  }
  const completed = new Set<string>()
  const runtime = {
    createAgentSession: vi.fn(async (request) => {
      const saved = repository.getRun(run.id)!
      const paneKey = `${request.placement.tabId}:${request.placement.leafId}`
      expect(
        saved.executions.some(
          (execution) =>
            execution.operationId === request.clientOperationId &&
            execution.executionPaneKey === paneKey &&
            execution.status === 'running'
        )
      ).toBe(true)
      return {
        terminal: {
          handle: `term-${request.clientOperationId}`,
          tabId: request.placement.tabId,
          paneKey,
          worktreeId: 'work-1',
          title: null
        },
        disposition: 'created'
      }
    }),
    getTerminalLivenessVerdict: vi.fn(() => ({ status: 'live' })),
    getTerminalAgentStatus: vi.fn(async () => ({ status: 'working', isRunningAgent: true })),
    getExactWorkerProviderSession: vi.fn(),
    sendTerminal: vi.fn(async () => ({ accepted: true })),
    showManagedTerminalWorkspace: vi.fn(async () => ({
      id: 'work-1',
      repoId: 'repo-1',
      path: '/workspace',
      hostId: 'local'
    })),
    showRepo: vi.fn(async () => ({ connectionId: null })),
    resolveTerminalPane: vi.fn(() => ({ executionHostId: 'local' })),
    validateOrchestrationAgentLauncher: vi.fn()
  }
  const readTranscript = vi.fn(async (_runtime, execution: TeamExecution) =>
    completed.has(execution.id) ? authored(execution) : []
  )
  const service = new TeamExecutionService(runtime as unknown as TeamExecutionRuntime, repository, {
    readTranscript
  })
  return { run, runtime, service, repository, completed, readTranscript }
}

describe('TeamExecutionService', () => {
  const services: TeamExecutionService[] = []
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    services.forEach((service) => service.dispose())
    services.length = 0
    vi.useRealTimers()
  })

  it('executes the configured team leader, duplicate-provider workers, and authored summary in order', async () => {
    const h = harness()
    services.push(h.service)
    h.service.start(h.run)
    let run = await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
    expect(h.runtime.createAgentSession.mock.calls[0][0].agent).toBe('claude')
    expect(h.runtime.createAgentSession.mock.calls[0][0].prompt).toContain('서지윤 QA 팀장')
    expect(h.runtime.createAgentSession.mock.calls[0][0].prompt).toContain(
      '이미 저장된 팀 실행에 속한 내부 작업자'
    )
    expect(run.executions.map((execution) => execution.status)).toEqual([
      'running',
      'queued',
      'queued',
      'queued'
    ])
    h.completed.add(run.executions[0].id)
    run = await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(3)
    expect(run.executions.slice(1, 3).every((execution) => execution.status === 'running')).toBe(
      true
    )
    h.completed.add(run.executions[1].id)
    run = await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(3)
    h.completed.add(run.executions[2].id)
    run = await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(4)
    expect(h.runtime.createAgentSession.mock.calls[3][0].prompt).toContain('db 실제 결과')
    h.completed.add(run.executions[3].id)
    run = await h.service.poll(h.run.id)
    expect(run.status).toBe('completed')
    expect(run.executions.every((execution) => execution.sourceMessageIds.length === 1)).toBe(true)
  })

  it('does not treat user or tool text carrying the completion token as a finding', async () => {
    const h = harness()
    services.push(h.service)
    h.service.start(h.run)
    const run = await h.service.poll(h.run.id)
    h.readTranscript.mockResolvedValueOnce(authored(run.executions[0], 'user'))
    const checked = await h.service.poll(h.run.id)
    expect(checked.executions[0].status).toBe('running')
    expect(checked.executions[0].output).toBeNull()
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
  })

  it('retains an unconfirmed launch without spawning a duplicate on subsequent polls', async () => {
    const h = harness()
    services.push(h.service)
    h.runtime.createAgentSession.mockRejectedValueOnce(new Error('execution_owner_unavailable'))
    h.service.start(h.run)
    const run = await h.service.poll(h.run.id)
    expect(run.status).toBe('unverifiable')
    await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
  })

  it('keeps a mismatched launch placement unverifiable and never accepts its handle', async () => {
    const h = harness()
    services.push(h.service)
    h.runtime.createAgentSession.mockResolvedValueOnce({
      terminal: {
        handle: 'term-mismatched',
        tabId: 'other-tab',
        paneKey: 'other-tab:11111111-1111-4111-8111-111111111111',
        worktreeId: 'work-1',
        title: null
      },
      disposition: 'created'
    })
    h.service.start(h.run)

    const run = await h.service.poll(h.run.id)

    expect(run.status).toBe('unverifiable')
    expect(run.executions[0]?.terminalHandle).toBeNull()
    expect(run.executions[0]?.executionPaneKey).toBeTruthy()
    expect(run.executions[0]?.error).toContain('일치하지 않습니다')
    expect(h.repository.getRun(h.run.id)?.executions[0]?.status).toBe('unverifiable')
  })

  it('preserves unverifiable liveness and resumes reading the same terminal when contact returns', async () => {
    const h = harness()
    services.push(h.service)
    h.service.start(h.run)
    const run = await h.service.poll(h.run.id)
    h.runtime.getTerminalLivenessVerdict.mockReturnValueOnce({
      status: 'unverifiable',
      reason: 'host unavailable'
    } as never)
    expect((await h.service.poll(h.run.id)).status).toBe('unverifiable')
    h.completed.add(run.executions[0].id)
    expect((await h.service.poll(h.run.id)).executions[0].status).toBe('completed')
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(3)
  })

  it('blocks unsupported execution hosts before starting a local process', async () => {
    const h = harness()
    services.push(h.service)
    h.runtime.resolveTerminalPane.mockReturnValue({ executionHostId: 'ssh:remote' })
    h.service.start(h.run)
    expect((await h.service.poll(h.run.id)).status).toBe('failed')
    expect(h.runtime.createAgentSession).not.toHaveBeenCalled()
  })

  it('interrupts running members and never schedules remaining stages after stop', async () => {
    const h = harness()
    services.push(h.service)
    h.service.start(h.run)
    const run = await h.service.poll(h.run.id)
    const stopped = await h.service.stop(h.run.id)
    expect(stopped.status).toBe('stopped')
    expect(h.runtime.sendTerminal).toHaveBeenCalledWith(
      run.executions[0].terminalHandle,
      { interrupt: true },
      { inputKind: 'orchestration' }
    )
    await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
  })

  it('runs recommendation once and keeps its JSON prompt with the completion protocol', async () => {
    const initial = initialRun()
    initial.context.sessionId = 'settings'
    initial.executions = [
      {
        id: 'recommend',
        memberId: 'main',
        phase: 'recommendation',
        status: 'queued',
        terminalHandle: null,
        startedAt: null,
        completedAt: null,
        output: null,
        error: null,
        sourceMessageIds: [],
        operationId: '',
        prompt: 'Generate a team JSON document'
      }
    ]
    const h = harness(initial)
    services.push(h.service)
    h.runtime.resolveTerminalPane.mockImplementation(() => {
      throw new Error('settings has no pane')
    })
    h.service.start(h.run)
    const run = await h.service.poll(h.run.id)
    expect(h.runtime.createAgentSession.mock.calls[0][0].prompt).toContain(
      'Generate a team JSON document'
    )
    h.completed.add(run.executions[0].id)
    expect((await h.service.poll(h.run.id)).status).toBe('completed')
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
    expect(h.runtime.resolveTerminalPane).not.toHaveBeenCalled()
  })

  it('performs actual work in a one-person team', async () => {
    const initial = initialRun()
    initial.team.members = initial.team.members.slice(0, 1)
    const h = harness(initial)
    services.push(h.service)
    h.service.start(h.run)
    let run = await h.service.poll(h.run.id)
    expect(run.executions.map((execution) => execution.phase)).toEqual(['plan', 'work', 'summary'])
    h.completed.add(run.executions[0].id)
    run = await h.service.poll(h.run.id)
    expect(run.executions[1].memberId).toBe('main')
    expect(run.executions[1].status).toBe('running')
    expect(h.runtime.createAgentSession.mock.calls[1][0].prompt).toContain('실제로 수행')
  })

  it('routes a followup only to its snapshot member and rejects a changed payload with the same key', async () => {
    const initial = initialRun()
    initial.team.members = initial.team.members.slice(0, 1)
    const h = harness(initial)
    services.push(h.service)
    h.service.start(h.run)
    for (let index = 0; index < 4; index++) {
      const run = await h.service.poll(h.run.id)
      run.executions
        .filter((execution) => execution.status === 'running')
        .forEach((execution) => h.completed.add(execution.id))
    }
    const followup = await h.service.followup(
      h.run.id,
      'main',
      'API 예외 처리를 설명해 주세요',
      'question-key'
    )
    expect(followup.executions.at(-1)?.phase).toBe('followup')
    expect(followup.executions.at(-1)?.requestInput).toBe('API 예외 처리를 설명해 주세요')
    const same = await h.service.followup(
      h.run.id,
      'main',
      'API 예외 처리를 설명해 주세요',
      'question-key'
    )
    expect(same.executions).toHaveLength(4)
    await expect(
      h.service.followup(h.run.id, 'main', '설명해 주세요', 'question-key')
    ).rejects.toThrow('다른 추가 질문')
    const run = await h.service.poll(h.run.id)
    expect(run.executions.filter((execution) => execution.status === 'running')).toHaveLength(1)
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(4)
  })

  it('keeps an unconfirmed stop fenced after the service is recreated', async () => {
    const h = harness()
    services.push(h.service)
    h.service.start(h.run)
    await h.service.poll(h.run.id)
    h.runtime.sendTerminal.mockRejectedValueOnce(new Error('transport unavailable'))
    const stopped = await h.service.stop(h.run.id)
    expect(stopped.status).toBe('unverifiable')
    expect(stopped.stopRequested).toBe(true)
    const restarted = new TeamExecutionService(
      h.runtime as unknown as TeamExecutionRuntime,
      h.repository
    )
    services.push(restarted)
    expect((await restarted.poll(h.run.id)).status).toBe('unverifiable')
    expect(h.runtime.createAgentSession).toHaveBeenCalledTimes(1)
  })
})
