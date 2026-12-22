import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Project, ProjectHostSetup } from '../../shared/project/project-types'
import type { Repo } from '../../shared/repository/repo-types'
import type { Worktree } from '../../shared/worktree/types'
import {
  enumerateConversationProjects,
  resolveConversationProjectTarget,
  type ConversationTargetStore
} from './conversation-targets'

describe('conversation project targets', () => {
  let directory: string
  let project: Project
  let setup: ProjectHostSetup
  let repo: Repo
  let store: ConversationTargetStore

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'orca-conversation-targets-'))
    project = {
      id: 'project',
      displayName: 'Notes',
      badgeColor: 'blue',
      kind: 'folder',
      sourceRepoIds: ['repo'],
      createdAt: 1,
      updatedAt: 1
    }
    repo = {
      id: 'repo',
      displayName: 'Notes',
      path: directory,
      badgeColor: 'blue',
      addedAt: 1,
      kind: 'folder'
    }
    setup = {
      id: 'setup',
      projectId: project.id,
      repoId: repo.id,
      hostId: 'local',
      path: directory,
      displayName: 'Notes',
      setupState: 'ready',
      setupMethod: 'imported-existing-folder',
      createdAt: 1,
      updatedAt: 1
    }
    store = {
      getProjects: () => [project],
      getProjectHostSetups: () => [setup],
      getRepos: () => [repo]
    }
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  function target(workspaceId?: string) {
    return { kind: 'project' as const, projectId: project.id, setupId: setup.id, workspaceId }
  }

  function workspace(patch: Partial<Worktree> = {}): Worktree {
    return {
      id: 'workspace',
      repoId: repo.id,
      projectId: project.id,
      projectHostSetupId: setup.id,
      hostId: 'local',
      path: directory,
      displayName: 'Feature',
      comment: '',
      linkedIssue: null,
      linkedPR: null,
      linkedLinearIssue: null,
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      lastActivityAt: 1,
      head: '',
      branch: 'feature',
      isBare: false,
      isMainWorktree: false,
      ...patch
    }
  }

  it('lists and resolves registered folder projects without Git', async () => {
    expect(enumerateConversationProjects(store)).toEqual([
      expect.objectContaining({ projectId: 'project', setupId: 'setup', supported: true })
    ])
    const resolved = await resolveConversationProjectTarget(store, target())
    expect(resolved.cwd).toBe(await realpath(directory))
    expect(resolved.repo.kind).toBe('folder')
    expect(resolved.host.kind).toBe('local')
  })

  it('searches project names, registered paths and host labels', () => {
    expect(enumerateConversationProjects(store, 'notes LOCAL')).toHaveLength(1)
    expect(enumerateConversationProjects(store, directory)).toHaveLength(1)
    expect(enumerateConversationProjects(store, 'absent')).toEqual([])
  })

  it('rejects forged project/setup/workspace relations and removed registrations', async () => {
    await expect(
      resolveConversationProjectTarget(store, { ...target(), projectId: 'other' })
    ).rejects.toThrow('no longer registered')
    await expect(
      resolveConversationProjectTarget(store, target(`repo::${directory}`))
    ).rejects.toThrow('no longer registered')
    project.sourceRepoIds = []
    expect(enumerateConversationProjects(store)).toEqual([])
    await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow('registered')
  })

  it('exposes not-ready locations without allowing their execution', async () => {
    setup.setupState = 'setting-up'
    expect(enumerateConversationProjects(store)[0].supported).toBe(false)
    await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow('not ready')
  })

  it('never resolves an SSH project on the client by default', async () => {
    setup.connectionId = 'server'
    setup.hostId = 'ssh:server'
    setup.path = '/remote/notes'
    const row = enumerateConversationProjects(store)[0]
    expect(row).toMatchObject({ supported: false, hostLabel: 'SSH: server' })
    await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow('not supported')
  })

  it('returns remote paths unchanged only when the owner capability is provided', async () => {
    repo.connectionId = 'server'
    setup.path = '/host-only/notes'
    const resolved = await resolveConversationProjectTarget(store, target(), {
      isHostSupported: (_setup, host) => host.kind === 'ssh'
    })
    expect(resolved.cwd).toBe('/host-only/notes')
    expect(resolved.host).toMatchObject({ kind: 'ssh', connectionId: 'server' })
  })

  it('rejects conflicting SSH identities even when a runner is available', async () => {
    setup.hostId = 'ssh:one'
    repo.connectionId = 'two'
    await expect(
      resolveConversationProjectTarget(store, target(), {
        isHostSupported: () => true
      })
    ).rejects.toThrow('not recognized')
  })

  it.each(['executionHostId', 'runtimeOwnerEnvironmentId'] as const)(
    'does not treat a runtime project as local when identified by %s',
    async (field) => {
      if (field === 'executionHostId') {
        repo.executionHostId = 'runtime:paired'
      } else {
        setup.runtimeOwnerEnvironmentId = 'paired'
      }
      expect(enumerateConversationProjects(store)[0]).toMatchObject({
        supported: false,
        hostLabel: 'Runtime: paired'
      })
      await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow(
        'not supported'
      )
    }
  )

  it('keeps WSL preference and UNC targets out of the native runner', () => {
    project.localWindowsRuntimePreference = { kind: 'wsl', distro: 'Ubuntu' }
    expect(enumerateConversationProjects(store, '', { platform: 'win32' })[0]).toMatchObject({
      supported: false,
      hostLabel: 'WSL: Ubuntu'
    })
    project.localWindowsRuntimePreference = { kind: 'inherit-global' }
    expect(
      enumerateConversationProjects(store, '', {
        platform: 'win32',
        globalWindowsRuntimeDefault: { kind: 'wsl', distro: 'Debian' }
      })[0].hostLabel
    ).toBe('WSL: Debian')
    setup.path = '\\\\wsl.localhost\\Ubuntu\\home\\notes'
    expect(enumerateConversationProjects(store, '', { platform: 'win32' })[0].supported).toBe(false)
  })

  it('uses only workspaces supplied by the trusted runtime snapshot', async () => {
    const checkout = join(directory, 'feature')
    await mkdir(checkout)
    const valid = workspace({ path: checkout })
    const options = { workspaces: [valid, workspace({ id: 'foreign', repoId: 'other' })] }
    expect(enumerateConversationProjects(store, '', options).map((row) => row.workspaceId)).toEqual(
      [undefined, valid.id]
    )
    const resolved = await resolveConversationProjectTarget(store, target(valid.id), options)
    expect(resolved.cwd).toBe(await realpath(checkout))
    await expect(
      resolveConversationProjectTarget(store, target('foreign'), options)
    ).rejects.toThrow('registered')
  })

  it('rejects mismatched workspace setup and host metadata', () => {
    const workspaces = [
      workspace({ projectHostSetupId: 'other' }),
      workspace({ hostId: 'ssh:other' }),
      workspace({ runtimeOwnerEnvironmentId: 'other' }),
      workspace({ projectId: 'other' }),
      workspace({ isArchived: true })
    ]
    expect(enumerateConversationProjects(store, '', { workspaces })).toHaveLength(1)
  })

  it('canonicalizes a registered symlink root and rejects files and relative paths', async () => {
    const canonical = join(directory, 'canonical')
    await mkdir(canonical)
    setup.path = join(directory, 'alias')
    await symlink(canonical, setup.path, 'junction')
    expect((await resolveConversationProjectTarget(store, target())).cwd).toBe(
      await realpath(canonical)
    )
    setup.path = join(directory, 'file.txt')
    await writeFile(setup.path, 'text')
    await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow('directory')
    setup.path = 'relative/path'
    await expect(resolveConversationProjectTarget(store, target())).rejects.toThrow('absolute')
  })
})
