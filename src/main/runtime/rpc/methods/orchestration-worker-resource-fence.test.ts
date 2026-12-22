import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationRunPolicySnapshotV2
} from '../../../../shared/orchestration-playbook-types'
import type { OrchestrationRunResourceSnapshot } from '../../../../shared/orchestration-run-resource-snapshot'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import { fenceWorkerResources } from './orchestration-worker-resource-fence'

const { inspectRunResourcesMock } = vi.hoisted(() => ({ inspectRunResourcesMock: vi.fn() }))

vi.mock('./orchestration-run-resource-preparation', () => ({
  inspectRunResources: inspectRunResourcesMock
}))

const CHECKED_AT = '2026-08-25T10:00:00.000Z'

function policyV2(): OrchestrationPlaybookPolicyV2 {
  const source = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  return {
    ...source,
    schemaVersion: 2,
    workflow: {
      ...source.workflow,
      stages: source.workflow.stages.map((stage, index) => ({
        ...stage,
        requiredAccess: 'read-only' as const,
        pathClaims: { read: [], write: [] },
        resourceBindings:
          index === 0
            ? [
                {
                  id: 'review-skill',
                  kind: 'skill' as const,
                  selector: {
                    scope: 'global' as const,
                    executionHost: { kind: 'run-host' as const },
                    provider: 'codex',
                    logicalKey: 'review'
                  },
                  required: true,
                  approval: 'inherit' as const,
                  inputs: []
                }
              ]
            : []
      }))
    }
  }
}

function policySnapshot(policy: OrchestrationPlaybookPolicyV2): OrchestrationRunPolicySnapshotV2 {
  return {
    runId: 'run-1',
    playbookId: 'playbook-1',
    playbookRevision: 2,
    playbookName: 'Resource policy',
    source: 'project',
    scope: { kind: 'project', projectId: 'project-1' },
    policyHash: 'policy-hash',
    createdAt: CHECKED_AT,
    policy,
    sourceV1: null
  }
}

function snapshot(hash = 'a'.repeat(64)): OrchestrationRunResourceSnapshot {
  return {
    runId: 'run-1',
    stageId: 'plan',
    bindingId: 'review-skill',
    resourceId: 'resource-1',
    executionHostId: 'ssh:build-box',
    contentHash: hash,
    sanitizedSummary: {
      kind: 'skill',
      name: 'review',
      provider: 'codex',
      sourceHint: 'home-codex'
    },
    availability: 'available',
    checkedAt: CHECKED_AT
  }
}

function currentPreflight(
  hash: string | null,
  availability: 'available' | 'missing' | 'invalid' | 'unverifiable' = 'available'
) {
  const current = snapshot(hash ?? 'a'.repeat(64))
  return {
    status: availability === 'available' ? ('ready' as const) : ('decision-required' as const),
    resolutions: [],
    diagnostics: [],
    snapshots: [
      {
        stageId: current.stageId,
        bindingId: current.bindingId,
        resourceId: current.resourceId,
        executionHostId: current.executionHostId,
        contentHash: hash,
        sanitizedSummary: current.sanitizedSummary,
        availability,
        checkedAt: CHECKED_AT
      }
    ],
    checkedAt: CHECKED_AT
  }
}

describe('worker resource dispatch fence', () => {
  const runtime = {} as OrcaRuntimeService
  const policy = policyV2()
  const storedSnapshot = snapshot()
  const db = {
    listRunResourceSnapshots: vi.fn(() => [storedSnapshot])
  } as unknown as OrchestrationDb

  beforeEach(() => {
    inspectRunResourcesMock.mockReset()
    vi.mocked(db.listRunResourceSnapshots).mockReturnValue([storedSnapshot])
  })

  async function fence(taskStageId: string | null = 'plan') {
    return fenceWorkerResources(
      runtime,
      db,
      { id: 'run-1' },
      { stage_id: taskStageId },
      { from: 'term-coordinator' },
      policySnapshot(policy)
    )
  }

  it('allows an unchanged host-owned resource and fences the original host identity', async () => {
    inspectRunResourcesMock.mockResolvedValue(currentPreflight('a'.repeat(64)))

    await expect(fence()).resolves.toBeUndefined()
    expect(inspectRunResourcesMock).toHaveBeenCalledWith(
      runtime,
      { policy, scope: { kind: 'project', projectId: 'project-1' } },
      {
        from: 'term-coordinator',
        projectId: 'project-1',
        expectedExecutionHostId: 'ssh:build-box'
      },
      undefined
    )
  })

  it('blocks dispatch when content changed after the Run snapshot', async () => {
    inspectRunResourcesMock.mockResolvedValue(currentPreflight('b'.repeat(64)))

    await expect(fence()).rejects.toMatchObject({
      code: 'resource_dispatch_blocked',
      data: {
        diagnostics: [expect.objectContaining({ code: 'resource_hash_changed' })]
      }
    })
  })

  it('requires a decision when the owning host becomes unverifiable', async () => {
    inspectRunResourcesMock.mockResolvedValue(currentPreflight(null, 'unverifiable'))

    await expect(fence()).rejects.toMatchObject({
      code: 'resource_dispatch_decision_required',
      data: {
        diagnostics: [expect.objectContaining({ code: 'resource_recheck_unverifiable' })]
      }
    })
  })

  it('rejects a resource-bound Task without a stage before host I/O', async () => {
    await expect(fence(null)).rejects.toMatchObject({ code: 'resource_dispatch_stage_required' })
    expect(inspectRunResourcesMock).not.toHaveBeenCalled()
  })
})
