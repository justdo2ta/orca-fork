// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project, ProjectHostSetup } from '../../../../shared/project-types'
import type { Repo } from '../../../../shared/repo-types'

const projectRepo: Repo = {
  id: 'repo-1',
  path: '/workspace/repo-1',
  displayName: 'Repo 1',
  badgeColor: '#000000',
  addedAt: 1,
  executionHostId: 'local'
}

const project: Project = {
  id: 'project-1',
  displayName: 'Repo 1',
  badgeColor: '#000000',
  sourceRepoIds: ['repo-1'],
  createdAt: 1,
  updatedAt: 1
}

const projectSetup: ProjectHostSetup = {
  id: 'setup-1',
  projectId: project.id,
  hostId: 'local',
  repoId: projectRepo.id,
  path: projectRepo.path,
  displayName: projectRepo.displayName,
  setupState: 'ready',
  setupMethod: 'legacy-repo',
  createdAt: 1,
  updatedAt: 1
}

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(() => Promise.resolve(true)),
  controller: {
    collection: {
      files: [{ path: 'AGENTS.md', category: 'instructions' }],
      total: 1,
      truncated: false
    },
    content: '# Instructions',
    dirty: false,
    error: null,
    isBinary: false,
    listing: false,
    loaded: true,
    reading: false,
    routeResolved: true,
    saving: false,
    selectedFile: { path: 'AGENTS.md', category: 'instructions' },
    selectedPath: 'AGENTS.md',
    loadFile: vi.fn(),
    refresh: vi.fn(),
    reset: vi.fn(),
    save: vi.fn(),
    setContent: vi.fn()
  },
  useAgentResources: vi.fn(),
  setHostSelection: vi.fn()
}))

vi.mock('@/hooks/useAgentResources', () => ({
  useAgentResources: (...args: unknown[]) => {
    mocks.useAgentResources(...args)
    return mocks.controller
  }
}))

vi.mock('@/components/confirmation-dialog-context', () => ({
  useConfirmationDialog: () => mocks.confirm
}))

vi.mock('@/store', () => ({
  useAppStore: (
    selector: (state: {
      repos: Repo[]
      projects: Project[]
      projectHostSetups: ProjectHostSetup[]
      activeRepoId: string
      worktreesByRepo: Record<string, unknown[]>
      runtimeStatusByEnvironmentId: Map<string, unknown>
      sshConnectionStates: Map<string, unknown>
      sshStateByEnvironment: Map<string, unknown>
      settingsProjectHostSelection: Record<string, string>
      settingsProjectSetupSelection: Record<string, string>
      setSettingsProjectHostSelection: typeof mocks.setHostSelection
    }) => unknown
  ) =>
    selector({
      repos: [projectRepo],
      projects: [project],
      projectHostSetups: [projectSetup],
      activeRepoId: projectRepo.id,
      worktreesByRepo: {},
      runtimeStatusByEnvironmentId: new Map(),
      sshConnectionStates: new Map(),
      sshStateByEnvironment: new Map(),
      settingsProjectHostSelection: {},
      settingsProjectSetupSelection: {},
      setSettingsProjectHostSelection: mocks.setHostSelection
    })
}))

import { AgentResourcesPane } from './AgentResourcesPane'

let root: Root | null = null
let container: HTMLDivElement | null = null

describe('AgentResourcesPane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.controller.dirty = false
  })

  afterEach(async () => {
    if (root) {
      await act(async () => root?.unmount())
    }
    root = null
    container?.remove()
    container = null
  })

  it('renders project and host selectors beside the detected resource editor', () => {
    const markup = renderToStaticMarkup(
      <AgentResourcesPane discardSignal={0} onDirtyChange={vi.fn()} />
    )

    expect(markup).toContain('for="agent-resources-project"')
    expect(markup).toContain('id="agent-resources-project"')
    expect(markup).toContain('for="agent-resources-host"')
    expect(markup).toContain('id="agent-resources-host"')
    expect(markup).toContain('/workspace/repo-1')
    expect(markup).toContain('AGENTS.md')
    expect(markup).toContain('Save file')
    expect(mocks.useAgentResources).toHaveBeenCalledWith(
      projectRepo,
      'repo-1::/workspace/repo-1',
      projectSetup,
      [],
      true
    )
  })

  it('reports dirty state and resets the editor when Settings confirms a discard', async () => {
    mocks.controller.dirty = true
    const onDirtyChange = vi.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    await act(async () => {
      root?.render(<AgentResourcesPane discardSignal={0} onDirtyChange={onDirtyChange} />)
    })
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    await act(async () => {
      root?.render(<AgentResourcesPane discardSignal={1} onDirtyChange={onDirtyChange} />)
    })
    expect(mocks.controller.reset).toHaveBeenCalledTimes(1)
  })
})
