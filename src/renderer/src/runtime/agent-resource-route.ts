import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../shared/execution-host/execution-host'
import type { ProjectHostSetup } from '../../../shared/project/project-types'
import type { Repo } from '../../../shared/repository/repo-types'
import { joinPath } from '@/lib/path'
import { getAgentResourceSetupRuntimeOwnerEnvironmentId } from '@/lib/agent-resource-setup-availability'
import {
  resolveWorktreeOperationRouteForHost,
  type WorktreeOperationRoute,
  type WorktreeOperationRouteState
} from '@/lib/workspace/ownership/worktree-operation-route'
import { routeForOwner } from '@/lib/workspace/ownership/worktree-owner-route'
import { readRuntimeFileContent } from './files/reads/runtime-file-read-client'
import type {
  RuntimeFileOperationArgs,
  RuntimeReadableFileContent
} from './files/runtime-file-client-types'

export type AgentResourceRoute = {
  key: string
  repoKey: string
  setupId: string
  setupKey: string
  repo: Repo
  context: RuntimeFileOperationArgs
}

export type AgentResourceHostSetup = Pick<
  ProjectHostSetup,
  | 'id'
  | 'projectId'
  | 'hostId'
  | 'executionHostId'
  | 'runtimeOwnerEnvironmentId'
  | 'repoId'
  | 'path'
  | 'setupState'
>

export function getAgentResourceRepoKey(repo: Repo): string {
  return JSON.stringify([
    repo.id,
    repo.path,
    repo.executionHostId ?? null,
    repo.connectionId ?? null
  ])
}

export function getAgentResourceSetupKey(setup: AgentResourceHostSetup): string {
  return JSON.stringify([
    setup.id,
    setup.projectId,
    setup.hostId,
    setup.executionHostId ?? null,
    setup.runtimeOwnerEnvironmentId ?? null,
    setup.repoId,
    setup.path,
    setup.setupState
  ])
}

function routesAgree(
  setupRoute: WorktreeOperationRoute,
  catalogRoute: WorktreeOperationRoute | null
): boolean {
  return (
    catalogRoute === null ||
    (catalogRoute.executionHostId === setupRoute.executionHostId &&
      (!catalogRoute.runtimeEnvironmentId ||
        !setupRoute.runtimeEnvironmentId ||
        catalogRoute.runtimeEnvironmentId === setupRoute.runtimeEnvironmentId))
  )
}

export function buildAgentResourceRoute(
  state: WorktreeOperationRouteState,
  repo: Repo | null,
  worktreeId: string | null,
  setup: AgentResourceHostSetup | null
): AgentResourceRoute | null {
  if (!repo || !worktreeId || !setup || setup.setupState !== 'ready') {
    return null
  }
  if (setup.repoId !== repo.id || setup.path !== repo.path) {
    return null
  }
  const executionHostId = setup.executionHostId ?? setup.hostId
  const repoHostId = getRepoExecutionHostId(repo)
  if (repoHostId !== setup.hostId && repoHostId !== executionHostId) {
    return null
  }
  const setupRoute = routeForOwner({
    hostId: executionHostId ?? undefined,
    runtimeOwnerEnvironmentId: getAgentResourceSetupRuntimeOwnerEnvironmentId(setup) ?? undefined
  })
  if (!setupRoute) {
    return null
  }
  const catalogRoute = resolveWorktreeOperationRouteForHost(state, worktreeId, executionHostId)
  if (!routesAgree(setupRoute, catalogRoute)) {
    return null
  }
  // The explicitly selected setup disambiguates rival HUBs. Prefer its runtime
  // owner when present; otherwise retain the canonical worktree catalog route.
  const operationRoute = setupRoute.runtimeEnvironmentId ? setupRoute : (catalogRoute ?? setupRoute)
  const executionHost = parseExecutionHostId(operationRoute.executionHostId)
  if (!executionHost) {
    return null
  }
  const connectionId =
    operationRoute.runtimeEnvironmentId === null && executionHost.kind === 'ssh'
      ? executionHost.targetId
      : undefined
  const repoKey = getAgentResourceRepoKey(repo)
  const setupKey = getAgentResourceSetupKey(setup)
  return {
    key: JSON.stringify([repoKey, setupKey, worktreeId, operationRoute]),
    repoKey,
    setupId: setup.id,
    setupKey,
    repo,
    context: {
      target: operationRoute.runtimeEnvironmentId
        ? { kind: 'environment', environmentId: operationRoute.runtimeEnvironmentId }
        : { kind: 'local' },
      worktreeId,
      worktreePath: repo.path,
      connectionId,
      expectedExecutionHostId: executionHost.kind === 'ssh' ? executionHost.id : 'local',
      ...(executionHost.kind === 'ssh' ? { expectedSshTargetId: executionHost.targetId } : {}),
      ...(connectionId ? { expectedExternalSshTargetId: connectionId } : {})
    }
  }
}

export function readAgentResourceRouteFile(
  route: AgentResourceRoute,
  relativePath: string
): Promise<RuntimeReadableFileContent> {
  return readRuntimeFileContent({
    target: route.context.target,
    filePath: joinPath(route.repo.path, relativePath),
    relativePath,
    worktreeId: route.context.worktreeId ?? undefined,
    connectionId: route.context.connectionId,
    expectedExternalSshTargetId: route.context.expectedExternalSshTargetId
  })
}
