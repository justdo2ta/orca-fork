import { randomUUID } from 'node:crypto'
import type {
  RuntimeCreateAgentSessionRequest,
  RuntimeCreateAgentSessionResult
} from '../../shared/agent-session/lifecycle/operations/agent-session-host-authority'
import type { TeamExecution, TeamMember, TeamRun } from '../../shared/agent-team-types'
import { makePaneKey, parsePaneKey } from '../../shared/workspace-layout/stable-pane-id'

export function prepareTeamExecutionSessionLaunch(
  run: TeamRun,
  execution: TeamExecution,
  member: TeamMember
): RuntimeCreateAgentSessionRequest | null {
  execution.executionPaneKey ||= makePaneKey(randomUUID(), randomUUID())
  const pane = parsePaneKey(execution.executionPaneKey)
  if (!pane) {
    execution.status = 'failed'
    execution.error = '팀 실행 패널 식별자가 올바르지 않습니다.'
    return null
  }
  execution.status = 'running'
  execution.startedAt ||= new Date().toISOString()
  return {
    clientOperationId: execution.operationId,
    worktree: `id:${run.context.worktreeId}`,
    agent: member.provider,
    prompt: execution.prompt,
    presentation: 'background',
    placement: { tabId: pane.tabId, leafId: pane.leafId },
    ...(member.model ? { launchPreferences: { model: member.model } } : {})
  }
}

export function acceptTeamExecutionSessionLaunch(
  execution: TeamExecution,
  created: RuntimeCreateAgentSessionResult
): boolean {
  if (created.terminal.paneKey !== execution.executionPaneKey) {
    execution.status = 'unverifiable'
    execution.error = '예약한 팀 실행 패널과 실제 시작된 패널이 일치하지 않습니다.'
    return false
  }
  execution.terminalHandle = created.terminal.handle
  return true
}
