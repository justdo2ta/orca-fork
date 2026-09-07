import type { TeamExecution, TeamRun } from '../../shared/agent-team-types'
import { createTeamExecution } from './team-execution-prompt'

export function ensureTeamExecutionStages(run: TeamRun): void {
  if (run.executions.length > 0) {
    return
  }
  const main = run.team.members.find((member) => member.kind === 'main')!
  const subs = run.team.members.filter((member) => member.kind === 'sub')
  const workers = subs.length ? subs : [main]
  run.executions = [
    createTeamExecution(main, 'plan'),
    ...workers.map((member) => createTeamExecution(member, 'work')),
    createTeamExecution(main, 'summary')
  ]
}

export function nextTeamExecutions(run: TeamRun): TeamExecution[] {
  const pendingFollowups = run.executions.filter(
    (execution) => execution.phase === 'followup' && execution.status === 'queued'
  )
  if (pendingFollowups.length) {
    return pendingFollowups.slice(0, 1)
  }
  const recommendation = run.executions.find((execution) => execution.phase === 'recommendation')
  if (recommendation) {
    return recommendation.status === 'queued' ? [recommendation] : []
  }
  const plan = run.executions.find((execution) => execution.phase === 'plan')!
  if (plan.status === 'queued') {
    return [plan]
  }
  if (plan.status !== 'completed') {
    return []
  }
  const workers = run.executions.filter((execution) => execution.phase === 'work')
  if (workers.some((execution) => execution.status === 'unverifiable')) {
    return []
  }
  const activeCount = workers.filter((execution) => execution.status === 'running').length
  const concurrency = run.team.workflow.strategy === 'parallel' ? run.team.workflow.maxParallel : 1
  const queued = workers.filter((execution) => execution.status === 'queued')
  if (queued.length) {
    return queued.slice(0, Math.max(0, concurrency - activeCount))
  }
  if (activeCount > 0) {
    return []
  }
  const summary = run.executions.find((execution) => execution.phase === 'summary')!
  return summary.status === 'queued' ? [summary] : []
}

export function refreshTeamRunStatus(run: TeamRun): void {
  const requiredFailure = run.executions.find((execution) => {
    const member = run.team.members.find((entry) => entry.memberId === execution.memberId)
    return (
      execution.status === 'failed' &&
      (execution.phase !== 'work' || member?.kind === 'main' || member?.required)
    )
  })
  if (requiredFailure) {
    run.status = 'failed'
    run.error = requiredFailure.error
    return
  }
  if (run.executions.some((execution) => execution.status === 'unverifiable')) {
    run.status = 'unverifiable'
    run.error = '실행 상태를 확인할 수 없습니다. 기존 실행을 확인한 뒤 이어집니다.'
    return
  }
  const unfinished = run.executions.some((execution) =>
    ['queued', 'running'].includes(execution.status)
  )
  run.status = unfinished ? 'running' : 'completed'
  run.error = null
}
