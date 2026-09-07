import { describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type { OrchestrationPlaybookPolicyV2 } from './orchestration-playbook-types'
import { diagnoseOrchestrationPlaybookV2 } from './orchestration-playbook-diagnostics'

function policyV2(): OrchestrationPlaybookPolicyV2 {
  const source = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  return {
    ...source,
    schemaVersion: 2,
    workflow: {
      ...source.workflow,
      stages: source.workflow.stages.map((stage) => ({
        ...stage,
        requiredAccess: 'read-only' as const,
        pathClaims: { read: [], write: [] },
        resourceBindings: []
      }))
    }
  }
}

describe('orchestration playbook diagnostics', () => {
  it('reports authoring access and write-claim conflicts as warnings', () => {
    const policy = policyV2()
    const architecture = policy.workflow.stages[1]!
    architecture.requiredAccess = 'write'
    architecture.pathClaims.write = ['src/shared/config.ts', 'src/**']
    const experience = policy.workflow.stages[2]!
    experience.pathClaims.write = ['src/shared/config.ts']

    const diagnostics = diagnoseOrchestrationPlaybookV2({
      policy,
      scope: { kind: 'global' }
    })

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'stage_access_conflict', severity: 'warning' }),
        expect.objectContaining({ code: 'path_claim_conflict', severity: 'warning' }),
        expect.objectContaining({ code: 'path_claim_overlap_uncertain', severity: 'warning' })
      ])
    )
  })

  it('promotes confirmed stage access conflicts to activation blockers', () => {
    const policy = policyV2()
    policy.workflow.stages[1]!.requiredAccess = 'write'

    const diagnostics = diagnoseOrchestrationPlaybookV2({
      policy,
      scope: { kind: 'global' },
      phase: 'activation'
    })

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'stage_access_conflict', severity: 'blocker' })
      ])
    )
  })

  it('blocks invalid selector scope, unregistered hosts, and ambiguity', () => {
    const policy = policyV2()
    policy.workflow.stages[0]!.resourceBindings = [
      {
        id: 'review-skill',
        kind: 'skill',
        selector: {
          scope: 'fixed-project',
          projectId: 'project-2',
          executionHost: { kind: 'fixed', environmentId: 'remote-1' },
          provider: 'codex',
          logicalKey: 'review'
        },
        required: true,
        approval: 'inherit',
        inputs: []
      }
    ]

    const diagnostics = diagnoseOrchestrationPlaybookV2({
      policy,
      scope: { kind: 'global' },
      registeredEnvironmentIds: ['remote-2'],
      resourceResolutions: [
        {
          stageId: 'plan',
          bindingId: 'review-skill',
          status: 'ambiguous',
          matches: []
        }
      ]
    })

    expect(diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        'selector_scope_invalid',
        'selector_host_missing',
        'selector_ambiguous'
      ])
    )
    expect(
      diagnostics
        .filter(({ code }) => code.startsWith('selector_'))
        .every(({ severity }) => severity === 'blocker')
    ).toBe(true)
  })

  it('distinguishes required missing from unverifiable resources', () => {
    const policy = policyV2()
    policy.workflow.stages[0]!.resourceBindings = [
      {
        id: 'required-skill',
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
    const diagnose = (status: 'missing' | 'unverifiable') =>
      diagnoseOrchestrationPlaybookV2({
        policy,
        scope: { kind: 'project', projectId: 'project-1' },
        resourceResolutions: [{ stageId: 'plan', bindingId: 'required-skill', status, matches: [] }]
      })

    expect(diagnose('missing')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'required_resource_missing', severity: 'blocker' })
      ])
    )
    expect(diagnose('unverifiable')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'required_resource_unverifiable',
          severity: 'warning'
        })
      ])
    )
  })
})
