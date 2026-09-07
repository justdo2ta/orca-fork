import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentResourceInventory } from '../../../../shared/agent-resource-inventory'
import { buildAgentResourceDescriptorId } from '../../../../shared/agent-resource-index'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import type { OrchestrationDb } from '../../orchestration/db'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../core'
import type { IPtyProvider } from '../../../providers/pty-provider-contract'
import { ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY } from '../../../../shared/orchestration-resource-relay-contract'
import type * as WslModule from '../../../wsl'
import { createOrchestrationRpcHarness } from './orchestration-rpc-test-harness'
import { ORCHESTRATION_RUN_METHODS } from './orchestration-runs'

const { buildInventoryMock, buildWslInventoryMock, getWslHomeAsyncMock } = vi.hoisted(() => ({
  buildInventoryMock: vi.fn(),
  buildWslInventoryMock: vi.fn(),
  getWslHomeAsyncMock: vi.fn()
}))

vi.mock('../../../agent-resources/native-orchestration-resource-inventory', () => ({
  buildNativeOrchestrationResourceInventory: buildInventoryMock
}))
vi.mock('../../../agent-resources/wsl-orchestration-resource-inventory', () => ({
  buildWslOrchestrationResourceInventory: buildWslInventoryMock
}))
vi.mock('../../../wsl', async (importOriginal) => ({
  ...(await importOriginal<typeof WslModule>()),
  getWslHomeAsync: getWslHomeAsyncMock
}))

const CHECKED_AT = '2026-08-25T10:00:00.000Z'

function inventory(entries = true, executionHostId = 'local'): AgentResourceInventory {
  const descriptor = {
    id: buildAgentResourceDescriptorId({
      executionHostId,
      scope: 'global',
      projectId: null,
      provider: 'codex',
      sourceIdentity: 'skill-review'
    }),
    logicalKey: 'review',
    kind: 'skill' as const,
    scope: 'global' as const,
    projectId: null,
    executionHostId,
    provider: 'codex',
    displayName: 'Review',
    sourceHint: 'home-codex',
    relativePath: 'review/SKILL.md',
    contentHash: 'a'.repeat(64),
    modifiedAt: 100,
    availability: 'available' as const,
    evidence: 'filesystem' as const
  }
  return {
    entries: entries
      ? [
          {
            descriptor,
            sanitizedSummary: {
              kind: 'skill',
              name: 'review',
              provider: 'codex',
              sourceHint: 'home-codex'
            }
          }
        ]
      : [],
    sources: [
      {
        sourceHint: 'home-codex',
        kind: 'skill',
        scope: 'global',
        projectId: null,
        executionHostId,
        providers: ['codex'],
        availability: 'available',
        checkedAt: CHECKED_AT
      }
    ],
    checkedAt: CHECKED_AT
  }
}

function saveBoundPlaybook(db: OrchestrationDb) {
  const source = db.saveOrchestrationPlaybook({
    name: 'RPC preflight source',
    policy: structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  })
  const promoted = db.promoteOrchestrationPlaybookToV2({
    id: source.id,
    expectedRevision: source.revision
  })
  promoted.policy.workflow.stages[0]!.resourceBindings = [
    {
      id: 'review-skill',
      kind: 'skill',
      selector: {
        scope: 'global',
        executionHost: { kind: 'run-host' },
        provider: 'codex',
        logicalKey: 'review'
      },
      required: true,
      approval: 'inherit',
      inputs: []
    }
  ]
  return db.saveOrchestrationPlaybookV2({
    id: promoted.id,
    expectedRevision: promoted.revision,
    name: promoted.name,
    policy: promoted.policy
  })
}

describe('orchestration.runCreate resource preflight', () => {
  const harness = createOrchestrationRpcHarness()
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let context: RpcContext

  function setup(): void {
    ;({ db, runtime, ctx: context } = harness.setup(false))
    vi.spyOn(runtime, 'getTerminalPaneKey').mockReturnValue(harness.coordinatorPaneKey)
    vi.spyOn(runtime, 'isTerminalRunningAgent').mockResolvedValue(true)
    vi.spyOn(runtime, 'getTerminalOrchestrationAgent').mockResolvedValue('codex')
    vi.spyOn(runtime, 'resolveTerminalContext').mockReturnValue({
      worktreeId: 'project-1::/workspace',
      connectionId: null
    })
    vi.spyOn(runtime, 'resolveProjectRuntimeForWorktree').mockReturnValue(undefined)
    vi.spyOn(runtime, 'getOrchestrationDispatchAuthority').mockReturnValue(null)
    vi.spyOn(runtime, 'getSshProviderForOrchestrationResourcePreflight').mockReturnValue(null)
    vi.spyOn(runtime, 'resolveSkillDiscoveryProviderRoots').mockResolvedValue({})
    vi.spyOn(runtime, 'listRepos').mockReturnValue([
      {
        id: 'project-1',
        path: '/workspace',
        displayName: 'Project',
        badgeColor: '#000000',
        addedAt: 1,
        kind: 'folder',
        executionHostId: 'local'
      }
    ])
    buildInventoryMock.mockReset()
    buildInventoryMock.mockResolvedValue(inventory())
    buildWslInventoryMock.mockReset()
    getWslHomeAsyncMock.mockReset()
    getWslHomeAsyncMock.mockResolvedValue('\\\\wsl.localhost\\Ubuntu\\home\\me')
  }

  afterEach(() => harness.cleanup())

  async function create(playbookId: string, revision: number, projectId?: string) {
    const method = ORCHESTRATION_RUN_METHODS.find(
      (candidate) => candidate.name === 'orchestration.runCreate'
    )!
    return method.handler(
      {
        objective: 'Preflighted RPC Run',
        from: 'term_coord',
        playbookId,
        expectedPlaybookRevision: revision,
        ...(projectId ? { projectId } : {})
      },
      context
    )
  }

  it('stores ready host-owned snapshots and returns the additive preflight field', async () => {
    setup()
    const playbook = saveBoundPlaybook(db)

    const result = (await create(playbook.id, playbook.revision)) as {
      run: { id: string }
      resourcePreflight: { status: string }
    }

    expect(result.resourcePreflight.status).toBe('ready')
    expect(db.listRunResourceSnapshots(result.run.id)).toHaveLength(1)
    expect(buildInventoryMock).toHaveBeenCalledOnce()
  })

  it('fails before Run creation when required resources are confirmed missing', async () => {
    setup()
    buildInventoryMock.mockResolvedValue(inventory(false))
    const playbook = saveBoundPlaybook(db)

    await expect(create(playbook.id, playbook.revision)).rejects.toMatchObject({
      code: 'resource_preflight_blocked'
    })
    expect(db.listRuns().runs.filter((run) => run.legacy === 0)).toEqual([])
  })

  it('never substitutes local inspection for an SSH-owned coordinator', async () => {
    setup()
    vi.mocked(runtime.resolveTerminalContext).mockReturnValue({
      worktreeId: 'project-1::/workspace',
      connectionId: 'ssh-target'
    })
    const requestHostRpc = vi.fn(async () => ({ capabilities: [] }))
    vi.mocked(runtime.getSshProviderForOrchestrationResourcePreflight).mockReturnValue({
      requestHostRpc
    } as unknown as IPtyProvider)
    const playbook = saveBoundPlaybook(db)

    await expect(create(playbook.id, playbook.revision)).rejects.toMatchObject({
      code: 'resource_preflight_ssh_capability_required'
    })
    expect(buildInventoryMock).not.toHaveBeenCalled()
  })

  it('stores relay-owned snapshots when the SSH host advertises preflight', async () => {
    setup()
    vi.mocked(runtime.resolveTerminalContext).mockReturnValue({
      worktreeId: 'project-1::/workspace',
      connectionId: 'ssh-target'
    })
    const requestHostRpc = vi.fn(async (method: string, _params?: unknown) =>
      method === 'relay.status'
        ? { capabilities: [ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY] }
        : inventory(true, 'ssh:ssh-target')
    )
    vi.mocked(runtime.getSshProviderForOrchestrationResourcePreflight).mockReturnValue({
      requestHostRpc
    } as unknown as IPtyProvider)
    vi.mocked(runtime.listRepos).mockReturnValue([
      {
        id: 'project-1',
        path: '/workspace',
        displayName: 'Project',
        badgeColor: '#000000',
        addedAt: 1,
        kind: 'folder',
        connectionId: 'ssh-target',
        executionHostId: 'ssh:ssh-target'
      }
    ])
    const playbook = saveBoundPlaybook(db)

    const result = (await create(playbook.id, playbook.revision, 'repo:project-1')) as {
      run: { id: string }
    }

    expect(db.listRunResourceSnapshots(result.run.id)).toEqual([
      expect.objectContaining({ executionHostId: 'ssh:ssh-target' })
    ])
    expect(requestHostRpc.mock.calls.map(([method]) => method)).toEqual([
      'relay.status',
      'orchestration.resourcePreflight'
    ])
    expect(requestHostRpc.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({
        projects: [{ projectId: 'repo:project-1', rootPath: '/workspace' }],
        runProjectId: 'repo:project-1'
      })
    )
    expect(buildInventoryMock).not.toHaveBeenCalled()
  })

  it('reports a disconnected SSH owner as unverifiable', async () => {
    setup()
    vi.mocked(runtime.resolveTerminalContext).mockReturnValue({
      worktreeId: 'project-1::/workspace',
      connectionId: 'ssh-target'
    })
    const playbook = saveBoundPlaybook(db)

    await expect(create(playbook.id, playbook.revision)).rejects.toMatchObject({
      code: 'resource_preflight_unverifiable'
    })
    expect(buildInventoryMock).not.toHaveBeenCalled()
  })

  it('uses WSL-owned inspection for a WSL project without native fallback', async () => {
    setup()
    vi.mocked(runtime.resolveProjectRuntimeForWorktree).mockReturnValue({
      status: 'resolved',
      runtime: {
        kind: 'wsl',
        hostPlatform: 'wsl',
        projectId: 'project-1',
        distro: 'Ubuntu',
        reason: 'project-override',
        cacheKey: 'project-1:wsl:Ubuntu'
      }
    })
    buildWslInventoryMock.mockResolvedValue(inventory(true, 'wsl:Ubuntu'))
    const playbook = saveBoundPlaybook(db)

    const result = (await create(playbook.id, playbook.revision, 'repo:project-1')) as {
      run: { id: string }
    }

    expect(db.listRunResourceSnapshots(result.run.id)).toEqual([
      expect.objectContaining({ executionHostId: 'wsl:Ubuntu' })
    ])
    expect(buildInventoryMock).not.toHaveBeenCalled()
    expect(buildWslInventoryMock).toHaveBeenCalledOnce()
    expect(buildWslInventoryMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projects: [{ projectId: 'repo:project-1', rootPath: '/workspace' }],
        runProjectId: 'repo:project-1'
      })
    )
  })

  it('fails closed when terminal and project WSL distributions disagree', async () => {
    setup()
    vi.mocked(runtime.resolveProjectRuntimeForWorktree).mockReturnValue({
      status: 'resolved',
      runtime: {
        kind: 'wsl',
        hostPlatform: 'wsl',
        projectId: 'project-1',
        distro: 'Ubuntu',
        reason: 'project-override',
        cacheKey: 'project-1:wsl:Ubuntu'
      }
    })
    vi.mocked(runtime.getOrchestrationDispatchAuthority).mockReturnValue({
      runtimeId: 'runtime-test',
      terminalHandle: 'term_coord',
      ptyId: 'pty-1',
      worktreeId: 'project-1::/workspace',
      processIncarnation: 'pty-1:1',
      paneKey: harness.coordinatorPaneKey,
      launchTokenHash: null,
      hostScope: { kind: 'wsl', hostId: 'local', distro: 'Debian' }
    })
    const playbook = saveBoundPlaybook(db)

    await expect(create(playbook.id, playbook.revision)).rejects.toMatchObject({
      code: 'resource_preflight_unverifiable'
    })
    expect(buildInventoryMock).not.toHaveBeenCalled()
    expect(buildWslInventoryMock).not.toHaveBeenCalled()
  })
})
