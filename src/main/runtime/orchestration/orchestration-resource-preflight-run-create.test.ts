import { describe, expect, it } from 'vitest'
import type { AgentResourceInventory } from '../../../shared/agent-resource-inventory'
import { buildAgentResourceDescriptorId } from '../../../shared/agent-resource-index'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'
import { buildOrchestrationResourcePreflight } from '../../../shared/orchestration-resource-preflight'
import { OrchestrationDb } from './db/orchestration-db'

function saveBoundPlaybook(db: OrchestrationDb) {
  const source = db.saveOrchestrationPlaybook({
    name: 'Preflight source',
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

function inventory(): AgentResourceInventory {
  const checkedAt = '2026-08-25T10:00:00.000Z'
  const descriptor = {
    id: buildAgentResourceDescriptorId({
      executionHostId: 'local',
      scope: 'global',
      projectId: null,
      provider: 'codex',
      sourceIdentity: 'skill-review'
    }),
    logicalKey: 'review',
    kind: 'skill' as const,
    scope: 'global' as const,
    projectId: null,
    executionHostId: 'local',
    provider: 'codex',
    displayName: 'Review',
    sourceHint: 'home-codex',
    relativePath: 'review/SKILL.md',
    contentHash: 'a'.repeat(64),
    modifiedAt: 100,
    availability: 'available' as const,
    evidence: 'skill-discovery' as const
  }
  return {
    entries: [
      {
        descriptor,
        sanitizedSummary: {
          kind: 'skill',
          name: 'review',
          provider: 'codex',
          sourceHint: 'home-codex'
        }
      }
    ],
    sources: [
      {
        sourceHint: 'home-codex',
        kind: 'skill',
        scope: 'global',
        projectId: null,
        executionHostId: 'local',
        providers: ['codex'],
        availability: 'available',
        checkedAt
      }
    ],
    checkedAt
  }
}

describe('orchestration resource preflight Run creation', () => {
  it('passes only ready host-owned snapshots into the Run transaction', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const preflight = buildOrchestrationResourcePreflight({
      policy: playbook.policy,
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory()
    })
    expect(preflight.status).toBe('ready')

    const run = db.createRun({
      objective: 'Preflight-backed Run',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: preflight.snapshots
    })

    expect(db.listRunResourceSnapshots(run.id)).toEqual([
      { runId: run.id, ...preflight.snapshots[0]! }
    ])
    db.close()
  })

  it('rejects assignment drift inside the Run creation transaction', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    db.setOrchestrationPlaybookAssignmentV2({
      scope: { kind: 'global' },
      playbookId: playbook.id,
      expectedRevision: playbook.revision
    })
    const effective = db.resolveEffectiveOrchestrationPlaybookAny()!
    const preflight = buildOrchestrationResourcePreflight({
      policy: playbook.policy,
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory()
    })
    db.saveOrchestrationPlaybookV2({
      id: playbook.id,
      expectedRevision: playbook.revision,
      name: playbook.name,
      policy: { ...playbook.policy, promptGuidance: 'Changed after preflight' }
    })

    expect(() =>
      db.createRun({
        objective: 'Stale preflight',
        coordinatorHandle: 'term-codex',
        coordinatorPaneKey: 'pane-codex',
        resourceSnapshots: preflight.snapshots,
        expectedPolicyResolution: {
          playbookId: effective.playbook.id,
          playbookRevision: effective.playbook.revision,
          source: effective.source,
          scope: effective.scope
        }
      })
    ).toThrow(expect.objectContaining({ code: 'resource_preflight_stale' }))
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM runs WHERE legacy = 0').get()).toEqual({
      count: 0
    })
    db.close()
  })
})
