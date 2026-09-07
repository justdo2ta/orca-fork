import { describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type { OrchestrationPlaybookPolicyV2 } from './orchestration-playbook-types'
import { diagnoseRunResourceChanges } from './orchestration-run-resource-diagnostics'
import type {
  OrchestrationRunResourceObservation,
  OrchestrationRunResourceSnapshot
} from './orchestration-run-resource-snapshot'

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

function snapshot(): OrchestrationRunResourceSnapshot {
  return {
    runId: 'run-1',
    stageId: 'plan',
    bindingId: 'review-skill',
    resourceId: 'local:global:skill:codex:review',
    executionHostId: 'local',
    contentHash: 'a'.repeat(64),
    sanitizedSummary: { kind: 'skill', name: 'review', provider: 'codex' },
    availability: 'available',
    checkedAt: '2026-08-25T10:00:00.000Z'
  }
}

function observation(
  overrides: Partial<OrchestrationRunResourceObservation> = {}
): OrchestrationRunResourceObservation {
  const stored = snapshot()
  return {
    stageId: stored.stageId,
    bindingId: stored.bindingId,
    resourceId: stored.resourceId,
    executionHostId: stored.executionHostId,
    contentHash: stored.contentHash,
    availability: 'available',
    checkedAt: '2026-08-25T10:01:00.000Z',
    ...overrides
  }
}

describe('Run resource change diagnostics', () => {
  it('blocks content hash drift without silently accepting a new snapshot', () => {
    const diagnostics = diagnoseRunResourceChanges({
      policy: policyV2(),
      snapshots: [snapshot()],
      observations: [observation({ contentHash: 'b'.repeat(64) })]
    })

    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: 'resource_hash_changed',
        severity: 'blocker',
        remediation: expect.arrayContaining([
          expect.objectContaining({ kind: 'open-decision-gate' })
        ])
      })
    ])
  })

  it('keeps loss of host contact distinct from missing resources', () => {
    const unverifiable = diagnoseRunResourceChanges({
      policy: policyV2(),
      snapshots: [snapshot()],
      observations: [observation({ availability: 'unverifiable', contentHash: null })]
    })
    const missing = diagnoseRunResourceChanges({
      policy: policyV2(),
      snapshots: [snapshot()],
      observations: [observation({ availability: 'missing', contentHash: null })]
    })

    expect(unverifiable).toEqual([
      expect.objectContaining({ code: 'resource_recheck_unverifiable', severity: 'warning' })
    ])
    expect(missing).toEqual([
      expect.objectContaining({ code: 'resource_became_missing', severity: 'blocker' })
    ])
  })

  it('blocks a resource identity move across execution hosts', () => {
    const diagnostics = diagnoseRunResourceChanges({
      policy: policyV2(),
      snapshots: [snapshot()],
      observations: [observation({ executionHostId: 'ssh:build-host' })]
    })

    expect(diagnostics).toEqual([
      expect.objectContaining({ code: 'resource_identity_changed', severity: 'blocker' })
    ])
  })
})
