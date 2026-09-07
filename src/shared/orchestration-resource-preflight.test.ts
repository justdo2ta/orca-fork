import { describe, expect, it } from 'vitest'
import type { AgentResourceInventory } from './agent-resource-inventory'
import { buildAgentResourceDescriptorId } from './agent-resource-index'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type {
  OrchestrationPlaybookPolicyV2,
  StageResourceBinding
} from './orchestration-playbook-types'
import { buildOrchestrationResourcePreflight } from './orchestration-resource-preflight'

const CHECKED_AT = '2026-08-25T10:00:00.000Z'

function binding(overrides: Partial<StageResourceBinding> = {}): StageResourceBinding {
  return {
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
    inputs: [],
    ...overrides
  }
}

function policyV2(resourceBinding = binding()): OrchestrationPlaybookPolicyV2 {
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
        resourceBindings: index === 0 ? [resourceBinding] : []
      }))
    }
  }
}

function resourceEntry(sourceHint = 'home-codex') {
  const descriptor = {
    id: buildAgentResourceDescriptorId({
      executionHostId: 'local',
      scope: 'global',
      projectId: null,
      provider: 'codex',
      sourceIdentity: `skill-review-${sourceHint}`
    }),
    logicalKey: 'review',
    kind: 'skill' as const,
    scope: 'global' as const,
    projectId: null,
    executionHostId: 'local',
    provider: 'codex',
    displayName: 'Review',
    sourceHint,
    relativePath: 'review/SKILL.md',
    contentHash: 'a'.repeat(64),
    modifiedAt: 100,
    availability: 'available' as const,
    evidence: 'skill-discovery' as const
  }
  return {
    descriptor,
    sanitizedSummary: { kind: 'skill' as const, name: 'review', provider: 'codex', sourceHint }
  }
}

function inventory(overrides: Partial<AgentResourceInventory> = {}): AgentResourceInventory {
  return {
    entries: [resourceEntry()],
    sources: [
      {
        sourceHint: 'home-codex',
        kind: 'skill',
        scope: 'global',
        projectId: null,
        executionHostId: 'local',
        providers: ['codex'],
        availability: 'available',
        checkedAt: CHECKED_AT
      }
    ],
    checkedAt: CHECKED_AT,
    ...overrides
  }
}

describe('orchestration resource preflight', () => {
  it('resolves one host-owned resource into a sanitized immutable snapshot input', () => {
    const result = buildOrchestrationResourcePreflight({
      policy: policyV2(),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory()
    })

    expect(result).toMatchObject({
      status: 'ready',
      resolutions: [{ stageId: 'plan', bindingId: 'review-skill', status: 'resolved' }],
      diagnostics: [],
      snapshots: [
        {
          stageId: 'plan',
          bindingId: 'review-skill',
          executionHostId: 'local',
          contentHash: 'a'.repeat(64),
          availability: 'available',
          sanitizedSummary: { kind: 'skill', name: 'review', provider: 'codex' }
        }
      ]
    })
  })

  it('blocks ambiguous matches until sourceHint selects one source', () => {
    const ambiguousInventory = inventory({
      entries: [resourceEntry('home-codex'), resourceEntry('plugin-codex')],
      sources: [...inventory().sources, { ...inventory().sources[0]!, sourceHint: 'plugin-codex' }]
    })
    const ambiguous = buildOrchestrationResourcePreflight({
      policy: policyV2(),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: ambiguousInventory
    })
    const selected = buildOrchestrationResourcePreflight({
      policy: policyV2(
        binding({ selector: { ...binding().selector, sourceHint: 'plugin-codex' } })
      ),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: ambiguousInventory
    })

    expect(ambiguous.status).toBe('blocked')
    expect(ambiguous.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'selector_ambiguous' })])
    )
    expect(ambiguous.snapshots).toEqual([])
    expect(selected).toMatchObject({ status: 'ready', snapshots: [{ availability: 'available' }] })
  })

  it('keeps unavailable host evidence as a decision gate instead of missing', () => {
    const result = buildOrchestrationResourcePreflight({
      policy: policyV2(),
      scope: { kind: 'global' },
      runExecutionHostId: 'ssh:build-host',
      inventory: inventory({
        entries: [],
        sources: [
          {
            ...inventory().sources[0]!,
            executionHostId: 'ssh:build-host',
            availability: 'unverifiable'
          }
        ]
      })
    })

    expect(result).toMatchObject({
      status: 'decision-required',
      resolutions: [{ status: 'unverifiable' }],
      snapshots: [{ executionHostId: 'ssh:build-host', availability: 'unverifiable' }]
    })
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'required_resource_unverifiable',
          severity: 'warning'
        })
      ])
    )
  })

  it('blocks confirmed required-resource absence', () => {
    const result = buildOrchestrationResourcePreflight({
      policy: policyV2(),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory({ entries: [] })
    })

    expect(result.status).toBe('blocked')
    expect(result.resolutions).toEqual([expect.objectContaining({ status: 'missing' })])
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'required_resource_missing', severity: 'blocker' })
      ])
    )
  })

  it('blocks fixed hosts that are not registered without inventing an identity', () => {
    const fixedBinding = binding({
      selector: {
        scope: 'global',
        executionHost: { kind: 'fixed', environmentId: 'environment-1' },
        provider: 'codex',
        logicalKey: 'review'
      }
    })
    const result = buildOrchestrationResourcePreflight({
      policy: policyV2(fixedBinding),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory()
    })

    expect(result.status).toBe('blocked')
    expect(result.snapshots).toEqual([])
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'selector_host_missing' })])
    )
  })

  it('fails closed when a binding requires an unavailable before-use decision gate', () => {
    const result = buildOrchestrationResourcePreflight({
      policy: policyV2(binding({ approval: 'before-use' })),
      scope: { kind: 'global' },
      runExecutionHostId: 'local',
      inventory: inventory()
    })

    expect(result.status).toBe('decision-required')
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'resource_approval_required', severity: 'warning' })
      ])
    )
  })
})
