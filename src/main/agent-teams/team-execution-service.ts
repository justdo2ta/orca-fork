import { randomUUID } from 'node:crypto'
import type { TeamExecution, TeamMember, TeamRun } from '../../shared/agent-team-types'
import type { NativeChatMessage } from '../../shared/native-chat-types'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { TeamRepository } from './team-repository'
import { assertTeamExecutionHost } from './team-execution-host'
import {
  buildTeamExecutionPrompt,
  createTeamExecution,
  extractTeamExecutionResult,
  teamResultMarkers
} from './team-execution-prompt'
import { readTeamExecutionTranscript } from './team-execution-transcript'
import {
  ensureTeamExecutionStages,
  nextTeamExecutions,
  refreshTeamRunStatus
} from './team-execution-schedule'

export type TeamExecutionRuntime = Pick<
  OrcaRuntimeService,
  | 'createAgentSession'
  | 'getExactWorkerProviderSession'
  | 'getTerminalLivenessVerdict'
  | 'getTerminalAgentStatus'
  | 'sendTerminal'
  | 'showManagedTerminalWorkspace'
  | 'showRepo'
  | 'resolveTerminalPane'
  | 'validateOrchestrationAgentLauncher'
>
type ExecutionOptions = {
  pollIntervalMs?: number
  timeoutMs?: number
  readTranscript?: (
    runtime: TeamExecutionRuntime,
    execution: TeamExecution,
    member: TeamMember
  ) => Promise<NativeChatMessage[]>
}

export class TeamExecutionService {
  private readonly pending = new Map<string, Promise<TeamRun>>()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly stopRequests = new Set<string>()

  constructor(
    private readonly runtime: TeamExecutionRuntime,
    private readonly repository: Pick<TeamRepository, 'getRun' | 'saveRun'>,
    private readonly options: ExecutionOptions = {}
  ) {}

  start(run: TeamRun): void {
    if (run.stopRequested || ['completed', 'failed', 'stopped'].includes(run.status)) {
      return
    }
    ensureTeamExecutionStages(run)
    this.persist(run)
    this.schedule(run.id, 0)
  }

  poll(runId: string): Promise<TeamRun> {
    const pending = this.pending.get(runId)
    if (pending) {
      return pending
    }
    const next = this.advance(runId).finally(() => this.pending.delete(runId))
    this.pending.set(runId, next)
    return next
  }

  async stop(runId: string): Promise<TeamRun> {
    const initial = this.requireRun(runId)
    if (initial.status === 'completed' || initial.status === 'stopped') {
      return initial
    }
    this.stopRequests.add(runId)
    this.clearTimer(runId)
    this.persist(this.requireRun(runId))
    await this.pending.get(runId)
    const run = this.requireRun(runId)
    this.persist(run)
    let unconfirmed = false
    for (const execution of run.executions) {
      if (!['running', 'unverifiable', 'queued'].includes(execution.status)) {
        continue
      }
      if (execution.terminalHandle) {
        try {
          const verdict = this.runtime.getTerminalLivenessVerdict(execution.terminalHandle)
          if (verdict?.status === 'unverifiable') {
            throw new Error('실행 호스트에 중지 요청을 전달할 수 없습니다.')
          }
          const result = await this.runtime.sendTerminal(execution.terminalHandle, {
            interrupt: true
          })
          if (!result.accepted) {
            throw new Error('담당 AI가 중지 요청을 수락하지 않았습니다.')
          }
        } catch (error) {
          execution.status = 'unverifiable'
          execution.error = errorText(error)
          unconfirmed = true
          continue
        }
      } else if (execution.startedAt) {
        execution.status = 'unverifiable'
        execution.error = '시작 결과를 확인할 수 없어 중지 여부도 확인할 수 없습니다.'
        unconfirmed = true
        continue
      }
      execution.status = 'stopped'
      execution.completedAt = new Date().toISOString()
    }
    run.status = unconfirmed ? 'unverifiable' : 'stopped'
    run.error = unconfirmed ? '일부 팀원의 중지 요청을 확인할 수 없습니다.' : null
    this.persist(run)
    return run
  }

  async followup(
    runId: string,
    memberId: string,
    input: string,
    requestKey: string
  ): Promise<TeamRun> {
    await this.pending.get(runId)
    const run = this.requireRun(runId)
    const existing = run.executions.find((execution) => execution.requestKey === requestKey)
    if (existing) {
      if (existing.memberId !== memberId || existing.requestInput !== input) {
        throw new Error('같은 요청 식별자로 다른 추가 질문을 보낼 수 없습니다.')
      }
      return run
    }
    if (run.stopRequested || run.status !== 'completed') {
      throw new Error('팀 작업이 완료된 뒤 해당 팀원에게 추가 질문할 수 있습니다.')
    }
    const member = run.team.members.find((entry) => entry.memberId === memberId)
    const authored = run.executions.some(
      (execution) =>
        execution.memberId === memberId && execution.status === 'completed' && execution.output
    )
    if (!member || !authored || !input.trim()) {
      throw new Error('실제로 답변한 팀원과 추가 질문을 선택하세요.')
    }
    const execution = createTeamExecution(member, 'followup', requestKey)
    execution.requestInput = input
    execution.prompt = buildTeamExecutionPrompt(run, execution, member, input)
    run.executions.push(execution)
    run.status = 'running'
    this.persist(run)
    this.schedule(run.id, 0)
    return run
  }

  dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer)
    }
    this.timers.clear()
  }

  private async advance(runId: string): Promise<TeamRun> {
    const run = this.requireRun(runId)
    if (
      run.stopRequested ||
      ['completed', 'failed', 'stopped'].includes(run.status) ||
      this.stopRequests.has(runId)
    ) {
      return run
    }
    ensureTeamExecutionStages(run)
    const active = run.executions.filter((execution) =>
      ['running', 'unverifiable'].includes(execution.status)
    )
    await Promise.all(active.map((execution) => this.observe(run, execution)))
    refreshTeamRunStatus(run)
    if (run.status === 'running' && !this.stopRequests.has(runId)) {
      await Promise.all(nextTeamExecutions(run).map((execution) => this.launch(run, execution)))
      refreshTeamRunStatus(run)
    }
    this.persist(run)
    if (run.status === 'running' && !this.stopRequests.has(runId)) {
      this.schedule(run.id, this.options.pollIntervalMs ?? 2_000)
    }
    return run
  }

  private async launch(run: TeamRun, execution: TeamExecution): Promise<void> {
    const member = run.team.members.find((entry) => entry.memberId === execution.memberId)!
    try {
      await assertTeamExecutionHost(this.runtime, run, member)
      this.runtime.validateOrchestrationAgentLauncher(member.provider)
    } catch (error) {
      execution.status = 'failed'
      execution.error = errorText(error)
      return
    }
    if (this.stopRequests.has(run.id)) {
      return
    }
    execution.operationId ||= `${Date.now()}-${randomUUID().replaceAll('-', '')}`
    execution.expectedCompletionToken ||= randomUUID()
    const markers = teamResultMarkers(execution.expectedCompletionToken)
    if (!execution.prompt) {
      execution.prompt = buildTeamExecutionPrompt(run, execution, member)
    } else if (!execution.prompt.includes(markers.begin)) {
      execution.prompt += `\n\n최종 답변은 다음 표식 사이에 작성하세요:\n${markers.begin}\n최종 답변\n${markers.end}`
    }
    if (Buffer.byteLength(execution.prompt, 'utf8') > 256 * 1024) {
      execution.status = 'failed'
      execution.error = '팀 지침과 요청이 너무 깁니다. 내용을 줄인 뒤 다시 시작하세요.'
      return
    }
    execution.status = 'running'
    execution.startedAt = new Date().toISOString()
    this.persist(run)
    try {
      const created = await this.runtime.createAgentSession({
        clientOperationId: execution.operationId,
        worktree: `id:${run.context.worktreeId}`,
        agent: member.provider,
        prompt: execution.prompt,
        presentation: 'background',
        ...(member.model ? { launchPreferences: { model: member.model } } : {})
      })
      execution.terminalHandle = created.terminal.handle
    } catch (error) {
      // 시작 응답 손실은 프로세스가 없다는 증거가 아니다.
      execution.status = 'unverifiable'
      execution.error = errorText(error)
    }
    this.persist(run)
  }

  private async observe(run: TeamRun, execution: TeamExecution): Promise<void> {
    if (!execution.terminalHandle) {
      execution.status = 'unverifiable'
      execution.error = '기존 실행의 시작 결과를 확인할 수 없어 다시 실행하지 않았습니다.'
      return
    }
    const member = run.team.members.find((entry) => entry.memberId === execution.memberId)!
    try {
      const verdict = this.runtime.getTerminalLivenessVerdict(execution.terminalHandle)
      if (verdict?.status === 'unverifiable') {
        throw new Error(verdict.reason)
      }
      const read = this.options.readTranscript ?? readTeamExecutionTranscript
      const result = extractTeamExecutionResult(
        await read(this.runtime, execution, member),
        execution
      )
      if (result) {
        Object.assign(execution, result, {
          status: 'completed',
          error: null,
          completedAt: new Date().toISOString()
        })
        return
      }
      if (verdict?.status === 'exited') {
        execution.status = 'failed'
        execution.error = '담당 AI가 최종 결과를 남기기 전에 종료되었습니다.'
        return
      }
      const status = await this.runtime.getTerminalAgentStatus(execution.terminalHandle)
      execution.error =
        status.status === 'permission' ? '담당 AI의 터미널에서 권한 요청을 확인하세요.' : null
      execution.status = 'running'
      if (Date.now() - Date.parse(execution.startedAt!) > (this.options.timeoutMs ?? 30 * 60_000)) {
        throw new Error('최종 답변 확인 시간이 초과되었습니다. 담당 AI의 터미널을 확인하세요.')
      }
    } catch (error) {
      execution.status = 'unverifiable'
      execution.error = errorText(error)
    }
  }

  private schedule(runId: string, delay: number): void {
    this.clearTimer(runId)
    const timer = setTimeout(() => {
      this.timers.delete(runId)
      void this.poll(runId).catch(() => {})
    }, delay)
    timer.unref?.()
    this.timers.set(runId, timer)
  }

  private clearTimer(runId: string): void {
    const timer = this.timers.get(runId)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(runId)
    }
  }

  private requireRun(runId: string): TeamRun {
    const run = this.repository.getRun(runId)
    if (!run) {
      throw new Error('팀 실행을 찾을 수 없습니다.')
    }
    return run
  }

  private persist(run: TeamRun): void {
    if (this.stopRequests.has(run.id)) {
      run.stopRequested = true
    }
    run.updatedAt = new Date().toISOString()
    this.repository.saveRun(run)
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : '실행 상태를 확인할 수 없습니다.'
}
