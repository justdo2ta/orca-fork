import { realpath, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import type { ConversationProject, ConversationTarget } from '../../shared/conversation-types'
import {
  getLocalExecutionHostLabel,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  toSshExecutionHostId
} from '../../shared/execution-host/execution-host'
import type { Project, ProjectHostSetup } from '../../shared/project/project-types'
import {
  normalizeGlobalWindowsRuntimeDefault,
  normalizeProjectRuntimePreference
} from '../../shared/execution-host/project-runtime-preference'
import type { Repo } from '../../shared/repository/repo-types'
import type { Worktree } from '../../shared/worktree/types'
import { parseWslUncPath } from '../../shared/file-access/wsl-paths'

export type ConversationTargetStore = {
  getProjects(): Project[]
  getProjectHostSetups(): ProjectHostSetup[]
  getRepos(): Repo[]
}

export type ConversationExecutionHost = {
  kind: 'local' | 'ssh' | 'runtime' | 'wsl' | 'unsupported'
  id: string
  label: string
  connectionId?: string
  distro?: string
}

export type ConversationTargetOptions = {
  isHostSupported?: (setup: ProjectHostSetup, host: ConversationExecutionHost) => boolean
  workspaces?: readonly Worktree[]
  platform?: NodeJS.Platform
  globalWindowsRuntimeDefault?: unknown
}

export type ResolvedConversationProjectTarget = {
  cwd: string
  label: string
  setup: ProjectHostSetup
  repo: Repo
  host: ConversationExecutionHost
}

type ProjectEntry = {
  project: Project
  setup: ProjectHostSetup
  repo: Repo
  host: ConversationExecutionHost
  path: string
  workspace?: Worktree
  label: string
  reason?: string
}

function resolveHost(
  project: Project,
  setup: ProjectHostSetup,
  repo: Repo,
  options: ConversationTargetOptions
): ConversationExecutionHost {
  if (setup.runtimeOwnerEnvironmentId) {
    return {
      kind: 'runtime',
      id: toRuntimeExecutionHostId(setup.runtimeOwnerEnvironmentId),
      label: `Runtime: ${setup.runtimeOwnerEnvironmentId}`
    }
  }
  const hostIds = [setup.executionHostId, setup.hostId, repo.executionHostId]
  const parsed = hostIds.map(parseExecutionHostId)
  if (hostIds.some((id, index) => id && !parsed[index])) {
    return { kind: 'unsupported', id: 'unknown', label: 'Unknown host' }
  }
  const runtime = parsed.find((host) => host?.kind === 'runtime')
  if (runtime?.kind === 'runtime') {
    return { kind: 'runtime', id: runtime.id, label: `Runtime: ${runtime.environmentId}` }
  }
  const ssh = parsed.find((host) => host?.kind === 'ssh')
  const sshTargets = new Set([
    ...parsed.flatMap((host) => (host?.kind === 'ssh' ? [host.targetId] : [])),
    ...[setup.connectionId, repo.connectionId].filter((id): id is string => Boolean(id))
  ])
  if (sshTargets.size > 1) {
    return { kind: 'unsupported', id: 'conflicting', label: 'Conflicting SSH hosts' }
  }
  const connectionId =
    setup.connectionId ?? repo.connectionId ?? (ssh?.kind === 'ssh' ? ssh.targetId : undefined)
  if (connectionId) {
    return {
      kind: 'ssh',
      id: toSshExecutionHostId(connectionId),
      label: `SSH: ${connectionId}`,
      connectionId
    }
  }
  const platform = options.platform ?? process.platform
  if (platform === 'win32') {
    const unc = parseWslUncPath(setup.path)
    const preference = normalizeProjectRuntimePreference(project.localWindowsRuntimePreference)
    const inherited = normalizeGlobalWindowsRuntimeDefault(options.globalWindowsRuntimeDefault)
    const runtimePreference = preference.kind === 'inherit-global' ? inherited : preference
    if (unc || runtimePreference.kind === 'wsl') {
      const distro =
        unc?.distro ?? (runtimePreference.kind === 'wsl' ? runtimePreference.distro : null)
      return {
        kind: 'wsl',
        id: `wsl:${distro ?? ''}`,
        label: distro ? `WSL: ${distro}` : 'WSL',
        ...(distro ? { distro } : {})
      }
    }
  }
  return { kind: 'local', id: 'local', label: getLocalExecutionHostLabel(platform) }
}

function unsupportedReason(
  setup: ProjectHostSetup,
  host: ConversationExecutionHost,
  options: ConversationTargetOptions
): string | undefined {
  if (setup.setupState !== 'ready') {
    return 'This project location is not ready.'
  }
  if (host.kind === 'unsupported') {
    return 'The project execution host is not recognized.'
  }
  const supported = options.isHostSupported?.(setup, host) ?? host.kind === 'local'
  if (!supported) {
    return `Questions are not supported on ${host.label} by this connection.`
  }
  return undefined
}

function workspaceBelongsToEntry(workspace: Worktree, entry: ProjectEntry): boolean {
  if (workspace.repoId !== entry.repo.id || workspace.isArchived || workspace.prunable) {
    return false
  }
  if (workspace.projectId && workspace.projectId !== entry.project.id) {
    return false
  }
  if (workspace.projectHostSetupId && workspace.projectHostSetupId !== entry.setup.id) {
    return false
  }
  if (workspace.runtimeOwnerEnvironmentId !== entry.setup.runtimeOwnerEnvironmentId) {
    return false
  }
  return !workspace.hostId || workspace.hostId === entry.setup.hostId
}

function projectEntries(
  store: ConversationTargetStore,
  options: ConversationTargetOptions
): ProjectEntry[] {
  const projects = new Map(store.getProjects().map((project) => [project.id, project]))
  const repos = new Map(store.getRepos().map((repo) => [repo.id, repo]))
  const entries: ProjectEntry[] = []
  for (const setup of store.getProjectHostSetups()) {
    const project = projects.get(setup.projectId)
    const repo = repos.get(setup.repoId)
    if (!project || !repo || !project.sourceRepoIds.includes(repo.id)) {
      continue
    }
    const host = resolveHost(project, setup, repo, options)
    const entry: ProjectEntry = {
      project,
      setup,
      repo,
      host,
      path: setup.path,
      label: project.displayName,
      reason: unsupportedReason(setup, host, options)
    }
    entries.push(entry)
    for (const workspace of options.workspaces ?? []) {
      if (workspaceBelongsToEntry(workspace, entry)) {
        entries.push({
          ...entry,
          path: workspace.path,
          label: `${project.displayName} / ${workspace.displayName}`,
          workspace
        })
      }
    }
  }
  return entries
}

export function enumerateConversationProjects(
  store: ConversationTargetStore,
  query = '',
  options: ConversationTargetOptions = {}
): ConversationProject[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return projectEntries(store, options)
    .filter((entry) => {
      const searchable = `${entry.label} ${entry.path} ${entry.host.label}`.toLocaleLowerCase()
      return terms.every((term) => searchable.includes(term))
    })
    .map((entry) => ({
      projectId: entry.project.id,
      setupId: entry.setup.id,
      ...(entry.workspace ? { workspaceId: entry.workspace.id } : {}),
      label: entry.label,
      path: entry.path,
      hostLabel: entry.host.label,
      supported: !entry.reason,
      ...(entry.reason ? { reason: entry.reason } : {})
    }))
    .sort((left, right) => left.label.localeCompare(right.label))
}

export async function resolveConversationProjectTarget(
  store: ConversationTargetStore,
  target: Extract<ConversationTarget, { kind: 'project' }>,
  options: ConversationTargetOptions = {}
): Promise<ResolvedConversationProjectTarget> {
  const entry = projectEntries(store, options).find(
    (candidate) =>
      candidate.project.id === target.projectId &&
      candidate.setup.id === target.setupId &&
      candidate.workspace?.id === target.workspaceId
  )
  if (!entry) {
    throw new Error('The selected project location is no longer registered.')
  }
  if (entry.reason) {
    throw new Error(entry.reason)
  }
  let cwd = entry.path
  if (entry.host.kind === 'local') {
    if (!isAbsolute(cwd)) {
      throw new Error('The registered project location must be an absolute path.')
    }
    cwd = await realpath(cwd)
    if (!(await stat(cwd)).isDirectory()) {
      throw new Error('The registered project location is not a directory.')
    }
  }
  // 원격 경로의 정규화와 존재 확인은 실행 호스트가 담당한다.
  return { cwd, label: entry.label, setup: entry.setup, repo: entry.repo, host: entry.host }
}
