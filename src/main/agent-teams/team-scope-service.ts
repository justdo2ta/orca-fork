import { projectHostSetupProjectionFromRepos } from '../../shared/project/host-setup/project-host-setup-projection'
import { makePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import type {
  AgentTeamDraft,
  ResolvedTeamContext,
  TeamCatalog,
  TeamContext
} from '../../shared/agent-team-types'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'
import { detectInstalledAgentsWithShellPathHydration } from '../preflight/agent-detection'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'
import {
  folderWorkspaceKey,
  parseWorkspaceKey
} from '../../shared/workspace/identity/workspace-scope'
import type { FolderWorkspace } from '../../shared/folder-workspaces/folder-workspace-types'

export async function buildTeamCatalogContext(
  runtime: OrcaRuntimeService
): Promise<Omit<TeamCatalog, 'teams'>> {
  const projection = projectHostSetupProjectionFromRepos(runtime.listRepos())
  const folders = listTeamFolderWorkspaces(runtime)
  const folderIds = new Set(folders.map((folder) => folder.id))
  const [terminals, installed] = await Promise.all([
    runtime.listTerminals(undefined, 500),
    detectInstalledAgentsWithShellPathHydration()
  ])
  const projectByRepo = new Map(projection.setups.map((setup) => [setup.repoId, setup.projectId]))
  return {
    projects: [
      ...projection.projects.map((project) => ({
        projectId: project.id,
        name: project.displayName
      })),
      ...folders.map((folder) => ({ projectId: folderWorkspaceKey(folder.id), name: folder.name }))
    ],
    sessions: terminals.terminals
      .filter((terminal) => terminal.connected)
      .map((terminal) => ({
        sessionId: makePaneKey(terminal.tabId, terminal.leafId),
        worktreeId: terminal.worktreeId,
        projectId: projectIdForWorkspace(terminal.worktreeId, projectByRepo, folderIds),
        title: terminal.title ?? terminal.worktreePath
      })),
    providers: (['codex', 'claude', 'grok'] as const).map((provider) => ({
      provider,
      available: installed.includes(provider),
      ...(!installed.includes(provider)
        ? { reason: '이 실행 환경에 CLI를 설치하고 로그인하세요.' }
        : {})
    }))
  }
}

export async function resolveTeamContext(
  runtime: OrcaRuntimeService,
  context: TeamContext,
  allowSettings = false
): Promise<ResolvedTeamContext> {
  const workspace = await runtime.showManagedTerminalWorkspace(`id:${context.worktreeId}`)
  if (!(allowSettings && context.sessionId === 'settings')) {
    const terminal = runtime.resolveTerminalPane(context.sessionId, context.worktreeId)
    if (!terminal || terminal.worktreeId !== workspace.id) {
      throw new OrchestrationError(
        'team_session_mismatch',
        '선택한 세션을 확인할 수 없습니다. 세션을 다시 선택하세요.'
      )
    }
  }
  const scope = parseWorkspaceKey(workspace.id)
  if (scope?.type === 'folder') {
    const folder = listTeamFolderWorkspaces(runtime).find(
      (entry) => entry.id === scope.folderWorkspaceId
    )
    if (!folder) {
      throw new OrchestrationError(
        'team_project_missing',
        '폴더 워크스페이스를 확인할 수 없습니다.'
      )
    }
    return { ...context, projectId: folderWorkspaceKey(folder.id) }
  }
  const projection = projectHostSetupProjectionFromRepos(runtime.listRepos())
  const setup = projection.setups.find((entry) => entry.repoId === workspace.repoId)
  if (!setup) {
    throw new OrchestrationError('team_project_missing', '프로젝트를 확인할 수 없습니다.')
  }
  return { ...context, projectId: setup.projectId }
}

export function isTeamAvailable(team: AgentTeamDraft, context: ResolvedTeamContext): boolean {
  let match: { priority: number; allowed: boolean } | undefined
  for (const binding of team.bindings) {
    const target = binding.target
    const priority =
      target.kind === 'session'
        ? target.worktreeId === context.worktreeId && target.sessionId === context.sessionId
          ? 3
          : 0
        : target.kind === 'project'
          ? target.projectId === context.projectId
            ? 2
            : 0
          : 1
    if (priority > (match?.priority ?? 0)) {
      match = { priority, allowed: binding.availability === 'allow' }
    }
  }
  return match?.allowed === true
}

export async function validateTeamBindings(
  runtime: OrcaRuntimeService,
  draft: AgentTeamDraft
): Promise<void> {
  const projection = projectHostSetupProjectionFromRepos(runtime.listRepos())
  const projects = new Set([
    ...projection.projects.map((project) => project.id),
    ...listTeamFolderWorkspaces(runtime).map((folder) => folderWorkspaceKey(folder.id))
  ])
  for (const binding of draft.bindings) {
    if (binding.target.kind === 'project' && !projects.has(binding.target.projectId)) {
      throw new OrchestrationError(
        'team_project_missing',
        '삭제되었거나 다른 환경에 있는 프로젝트입니다.'
      )
    }
    if (binding.target.kind === 'session') {
      await resolveTeamContext(runtime, binding.target)
    }
  }
}

function listTeamFolderWorkspaces(runtime: OrcaRuntimeService): FolderWorkspace[] {
  return runtime.listFolderWorkspaces?.() ?? []
}

function projectIdForWorkspace(
  worktreeId: string,
  projectByRepo: Map<string, string>,
  folderIds: ReadonlySet<string>
): string | undefined {
  const scope = parseWorkspaceKey(worktreeId)
  if (scope?.type === 'folder') {
    return folderIds.has(scope.folderWorkspaceId)
      ? folderWorkspaceKey(scope.folderWorkspaceId)
      : undefined
  }
  const rawWorktreeId = scope?.type === 'worktree' ? scope.worktreeId : worktreeId
  return projectByRepo.get(getRepoIdFromWorktreeId(rawWorktreeId))
}
