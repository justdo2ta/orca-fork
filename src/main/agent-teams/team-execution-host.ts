import type { TeamMember, TeamRun } from '../../shared/agent-team-types'
import { getRepoRoutingConnectionId } from '../../shared/execution-host/execution-host'
import { isWslUncPath } from '../../shared/file-access/wsl-paths'
import { parseWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import type { TeamExecutionRuntime } from './team-execution-service'

export async function assertTeamExecutionHost(
  runtime: TeamExecutionRuntime,
  run: TeamRun,
  member: TeamMember
): Promise<void> {
  const workspace = await runtime.showManagedTerminalWorkspace(`id:${run.context.worktreeId}`)
  const recommendation = run.executions.every((execution) => execution.phase === 'recommendation')
  const pane =
    recommendation && run.context.sessionId === 'settings'
      ? null
      : runtime.resolveTerminalPane(run.context.sessionId, run.context.worktreeId)
  const folder = parseWorkspaceKey(workspace.id)?.type === 'folder'
  const repo = folder || !workspace.repoId ? null : await runtime.showRepo(`id:${workspace.repoId}`)
  if (
    workspace.hostId?.startsWith('ssh:') ||
    pane?.executionHostId?.startsWith('ssh:') ||
    (repo && getRepoRoutingConnectionId(repo))
  ) {
    throw new Error(
      'SSH 팀 결과 수집은 아직 지원하지 않습니다. 해당 호스트의 Orca 런타임에 연결하세요.'
    )
  }
  if (isWslUncPath(workspace.path) && member.provider === 'grok') {
    throw new Error(
      'WSL Grok의 실제 대화 기록 위치를 확인할 수 없습니다. Claude 또는 Codex를 선택하세요.'
    )
  }
}
