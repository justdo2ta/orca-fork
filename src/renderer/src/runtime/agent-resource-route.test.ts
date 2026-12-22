import { describe, expect, it } from 'vitest'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Repo } from '../../../shared/repository/repo-types'
import {
  buildAgentResourceRoute,
  getAgentResourceRepoKey,
  type AgentResourceHostSetup
} from './agent-resource-route'

type RouteState = Parameters<typeof buildAgentResourceRoute>[0]

const settings = {
  activeRuntimeEnvironmentId: 'focused-runtime'
} as GlobalSettings

function repo(overrides: Partial<Repo> = {}): Repo {
  return {
    id: 'repo-1',
    path: '/workspace/repo-1',
    displayName: 'Repo 1',
    badgeColor: '#000000',
    addedAt: 1,
    executionHostId: 'local',
    ...overrides
  }
}

function setup(overrides: Partial<AgentResourceHostSetup> = {}): AgentResourceHostSetup {
  return {
    id: 'setup-1',
    projectId: 'project-1',
    hostId: 'local',
    repoId: 'repo-1',
    path: '/workspace/repo-1',
    setupState: 'ready',
    ...overrides
  }
}

function state(project: Repo, worktrees: RouteState['worktreesByRepo'] = {}): RouteState {
  return {
    settings,
    repos: [project],
    worktreesByRepo: worktrees,
    detectedWorktreesByRepo: {}
  }
}

describe('agent resource route', () => {
  it('routes an explicitly local project locally instead of through the focused runtime', () => {
    const project = repo()
    const route = buildAgentResourceRoute(state(project), project, 'worktree-1', setup())

    expect(route?.context).toMatchObject({
      target: { kind: 'local' },
      worktreeId: 'worktree-1',
      worktreePath: '/workspace/repo-1',
      expectedExecutionHostId: 'local'
    })
  })

  it('routes runtime and direct SSH projects to their owning hosts', () => {
    const runtimeRepo = repo({ executionHostId: 'runtime:runtime-2' })
    const sshRepo = repo({ connectionId: 'ssh-1', executionHostId: 'ssh:ssh-1' })
    const runtimeRoute = buildAgentResourceRoute(
      state(runtimeRepo),
      runtimeRepo,
      'remote-worktree',
      setup({ hostId: 'runtime:runtime-2', executionHostId: 'runtime:runtime-2' })
    )
    const sshRoute = buildAgentResourceRoute(
      state(sshRepo),
      sshRepo,
      'ssh-worktree',
      setup({ hostId: 'ssh:ssh-1', executionHostId: 'ssh:ssh-1' })
    )

    expect(runtimeRoute?.context.target).toEqual({
      kind: 'environment',
      environmentId: 'runtime-2'
    })
    expect(sshRoute?.context).toMatchObject({
      target: { kind: 'local' },
      connectionId: 'ssh-1',
      expectedExecutionHostId: 'ssh:ssh-1',
      expectedSshTargetId: 'ssh-1',
      expectedExternalSshTargetId: 'ssh-1'
    })
  })

  it('preserves the paired HUB route for a nested SSH setup', () => {
    const project = repo({ executionHostId: 'runtime:hub-1' })
    const worktreeId = 'repo-1::/workspace/repo-1'
    const route = buildAgentResourceRoute(
      state(project, {
        'repo-1': [
          {
            id: worktreeId,
            repoId: 'repo-1',
            hostId: 'ssh:ssh-1',
            runtimeOwnerEnvironmentId: 'hub-1'
          }
        ]
      }),
      project,
      worktreeId,
      setup({
        hostId: 'runtime:hub-1',
        executionHostId: 'ssh:ssh-1',
        runtimeOwnerEnvironmentId: 'hub-1'
      })
    )

    expect(route?.context).toMatchObject({
      target: { kind: 'environment', environmentId: 'hub-1' },
      expectedExecutionHostId: 'ssh:ssh-1',
      expectedSshTargetId: 'ssh-1'
    })
    expect(route?.context.connectionId).toBeUndefined()
    expect(route?.context.expectedExternalSshTargetId).toBeUndefined()
  })

  it('includes host and setup ownership in route identities', () => {
    const local = repo()
    const remote = repo({ executionHostId: 'runtime:runtime-2' })
    const localRoute = buildAgentResourceRoute(state(local), local, 'worktree-1', setup())
    const remoteRoute = buildAgentResourceRoute(
      state(remote),
      remote,
      'worktree-1',
      setup({ id: 'setup-2', hostId: 'runtime:runtime-2' })
    )

    expect(getAgentResourceRepoKey(local)).not.toBe(getAgentResourceRepoKey(remote))
    expect(localRoute?.key).not.toBe(remoteRoute?.key)
  })

  it('fails closed without an exact ready setup or when catalog ownership conflicts', () => {
    const project = repo()
    expect(buildAgentResourceRoute(state(project), null, 'worktree-1', setup())).toBeNull()
    expect(buildAgentResourceRoute(state(project), project, null, setup())).toBeNull()
    expect(buildAgentResourceRoute(state(project), project, 'worktree-1', null)).toBeNull()
    expect(
      buildAgentResourceRoute(
        state(project),
        project,
        'worktree-1',
        setup({ setupState: 'setting-up' })
      )
    ).toBeNull()

    const conflicting = repo({ executionHostId: 'runtime:runtime-2' })
    expect(
      buildAgentResourceRoute(
        state(conflicting),
        conflicting,
        'worktree-1',
        setup({ hostId: 'runtime:runtime-3' })
      )
    ).toBeNull()
  })
})
