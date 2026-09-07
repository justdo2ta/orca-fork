import { describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type { OrchestrationPlaybookPolicyV2 } from './orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicyV2 } from './orchestration-playbook-validation'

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
                  id: 'unsafe-selector',
                  kind: 'skill' as const,
                  selector: {
                    scope: 'global' as const,
                    executionHost: { kind: 'run-host' as const },
                    provider: 'codex',
                    logicalKey: 'ghp_abcdefghijklmnopqrstuvwxyz'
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

describe('orchestration resource selector secret boundary', () => {
  it('rejects known token patterns from selector identity fields', () => {
    expect(validateOrchestrationPlaybookPolicyV2(policyV2())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'workflow.stages.0.resourceBindings.0.selector.logicalKey'
        })
      ])
    )
  })
})
