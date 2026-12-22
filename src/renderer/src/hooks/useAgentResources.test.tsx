// @vitest-environment happy-dom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Project, ProjectHostSetup } from '../../../shared/project/project-types'
import type { Repo } from '../../../shared/repository/repo-types'

type MockState = {
  settings: GlobalSettings
  repos: Repo[]
  projects: Project[]
  projectHostSetups: ProjectHostSetup[]
  worktreesByRepo: Record<string, never[]>
  detectedWorktreesByRepo: Record<string, { worktrees: never[] }>
  sshConnectionStates: Map<string, unknown>
  sshStateByEnvironment: Map<string, unknown>
}

const mocks = vi.hoisted(() => ({
  captureSshExpectation: vi.fn(),
  list: vi.fn(),
  read: vi.fn(),
  state: {
    repos: [],
    projects: [],
    projectHostSetups: [],
    worktreesByRepo: {},
    detectedWorktreesByRepo: {},
    settings: { activeRuntimeEnvironmentId: null },
    sshConnectionStates: new Map(),
    sshStateByEnvironment: new Map()
  } as unknown as MockState,
  write: vi.fn()
}))

vi.mock('@/runtime/agent-resource-runtime', () => ({
  listAgentResourceFiles: mocks.list
}))

vi.mock('@/runtime/files/reads/runtime-file-read-client', () => ({
  readRuntimeFileContent: mocks.read
}))

vi.mock('@/runtime/files/mutations/runtime-file-mutation-client', () => ({
  writeRuntimeFile: mocks.write
}))

vi.mock('@/runtime/hosts/ssh/ssh-mutation-expectation', () => ({
  captureDirectSshMutationExpectation: mocks.captureSshExpectation
}))

vi.mock('@/store', async () => ({
  useAppStore: (await import('zustand')).create(() => mocks.state)
}))

import { useAgentResources } from './useAgentResources'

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

function setup(projectRepo: Repo, overrides: Partial<ProjectHostSetup> = {}): ProjectHostSetup {
  return {
    id: `setup-${projectRepo.id}`,
    projectId: `project-${projectRepo.id}`,
    hostId: projectRepo.executionHostId ?? 'local',
    executionHostId: projectRepo.executionHostId,
    connectionId: projectRepo.connectionId,
    repoId: projectRepo.id,
    path: projectRepo.path,
    displayName: projectRepo.displayName,
    setupState: 'ready',
    setupMethod: 'legacy-repo',
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

function seed(projectRepo: Repo, hostSetup: ProjectHostSetup): void {
  mocks.state.repos = [projectRepo]
  mocks.state.projects = [
    {
      id: hostSetup.projectId,
      displayName: projectRepo.displayName,
      badgeColor: projectRepo.badgeColor,
      sourceRepoIds: [projectRepo.id],
      createdAt: 1,
      updatedAt: 1
    }
  ]
  mocks.state.projectHostSetups = [hostSetup]
}

function collection(path: string) {
  return {
    files: [{ path, category: 'instructions' as const }],
    total: 1,
    truncated: false
  }
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

describe('useAgentResources', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.state.settings = { activeRuntimeEnvironmentId: null } as GlobalSettings
    mocks.state.repos = []
    mocks.state.projects = []
    mocks.state.projectHostSetups = []
    mocks.state.worktreesByRepo = {}
    mocks.state.detectedWorktreesByRepo = {}
    mocks.state.sshConnectionStates = new Map()
    mocks.state.sshStateByEnvironment = new Map()
    mocks.list.mockResolvedValue(collection('AGENTS.md'))
    mocks.read.mockResolvedValue({ content: 'original', isBinary: false })
    mocks.write.mockResolvedValue(undefined)
  })

  afterEach(cleanup)

  it('loads inventory once across unrelated settings identity changes', async () => {
    const projectRepo = repo()
    const hostSetup = setup(projectRepo)
    seed(projectRepo, hostSetup)
    const view = renderHook(() => useAgentResources(projectRepo, 'worktree-1', hostSetup))

    await waitFor(() => expect(view.result.current.content).toBe('original'))
    expect(mocks.list).toHaveBeenCalledTimes(1)

    mocks.state.settings = { ...mocks.state.settings, activeRuntimeEnvironmentId: null }
    view.rerender()
    await act(() => Promise.resolve())
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })

  it('ignores a file read that finishes after the selected project host changes', async () => {
    const first = repo({ id: 'repo-1', path: '/workspace/one' })
    const second = repo({ id: 'repo-2', path: '/workspace/two' })
    const firstSetup = setup(first)
    const secondSetup = setup(second)
    const staleRead = deferred<{ content: string; isBinary: boolean }>()
    seed(first, firstSetup)
    mocks.list.mockImplementation((_context, rootPath: string) =>
      Promise.resolve(collection(rootPath.endsWith('/one') ? 'AGENTS.md' : 'CLAUDE.md'))
    )
    mocks.read.mockImplementation(({ filePath }: { filePath: string }) =>
      filePath.endsWith('/one/AGENTS.md')
        ? staleRead.promise
        : Promise.resolve({ content: 'second host', isBinary: false })
    )
    const view = renderHook(
      ({ projectRepo, worktreeId, hostSetup }) =>
        useAgentResources(projectRepo, worktreeId, hostSetup),
      { initialProps: { projectRepo: first, worktreeId: 'worktree-1', hostSetup: firstSetup } }
    )
    await waitFor(() => expect(view.result.current.selectedPath).toBe('AGENTS.md'))

    seed(second, secondSetup)
    view.rerender({ projectRepo: second, worktreeId: 'worktree-2', hostSetup: secondSetup })
    await waitFor(() => expect(view.result.current.content).toBe('second host'))

    await act(async () => {
      staleRead.resolve({ content: 'stale first host', isBinary: false })
      await staleRead.promise
    })
    expect(view.result.current.content).toBe('second host')
    expect(view.result.current.selectedPath).toBe('CLAUDE.md')
  })

  it('refuses to overwrite a file that changed after it was opened', async () => {
    const projectRepo = repo()
    const hostSetup = setup(projectRepo)
    seed(projectRepo, hostSetup)
    mocks.read
      .mockResolvedValueOnce({ content: 'original', isBinary: false })
      .mockResolvedValueOnce({ content: 'changed on disk', isBinary: false })
    const view = renderHook(() => useAgentResources(projectRepo, 'worktree-1', hostSetup))
    await waitFor(() => expect(view.result.current.loaded).toBe(true))
    act(() => view.result.current.setContent('my edit'))

    await act(async () => {
      await expect(view.result.current.save()).rejects.toThrow('changed on disk')
    })

    expect(mocks.write).not.toHaveBeenCalled()
    expect(view.result.current.dirty).toBe(true)
  })

  it('captures a fresh direct-SSH ownership expectation immediately before saving', async () => {
    const projectRepo = repo({ connectionId: 'ssh-1', executionHostId: 'ssh:ssh-1' })
    const hostSetup = setup(projectRepo)
    const expectation = {
      expectedExecutionHostId: 'ssh:ssh-1',
      expectedSshTargetId: 'ssh-1',
      expectedSshConnectionGeneration: 7
    }
    seed(projectRepo, hostSetup)
    mocks.captureSshExpectation.mockReturnValue(expectation)
    const view = renderHook(() => useAgentResources(projectRepo, 'worktree-1', hostSetup))
    await waitFor(() => expect(view.result.current.loaded).toBe(true))
    act(() => view.result.current.setContent('updated'))

    await act(async () => view.result.current.save())

    expect(mocks.captureSshExpectation).toHaveBeenCalledWith(mocks.state, 'ssh-1', null)
    expect(mocks.write).toHaveBeenCalledWith(
      expect.objectContaining(expectation),
      '/workspace/repo-1/AGENTS.md',
      'updated'
    )
    expect(view.result.current.dirty).toBe(false)
  })

  it('preserves a dirty editor while its host disconnects and reconnects', async () => {
    const projectRepo = repo()
    const hostSetup = setup(projectRepo)
    seed(projectRepo, hostSetup)
    const view = renderHook(
      ({ enabled }) => useAgentResources(projectRepo, 'worktree-1', hostSetup, [], enabled),
      { initialProps: { enabled: true } }
    )
    await waitFor(() => expect(view.result.current.loaded).toBe(true))
    act(() => view.result.current.setContent('unsaved edit'))

    view.rerender({ enabled: false })
    await act(() => Promise.resolve())
    expect(view.result.current.content).toBe('unsaved edit')
    expect(view.result.current.routeResolved).toBe(false)

    view.rerender({ enabled: true })
    await act(() => Promise.resolve())
    expect(view.result.current.content).toBe('unsaved edit')
    expect(mocks.list).toHaveBeenCalledTimes(1)
  })
})
