import { describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type { OrchestrationPlaybookV2 } from './orchestration-playbook-types'
import { findOrchestrationResourceBindingReferences } from './orchestration-resource-references'

function playbook(): OrchestrationPlaybookV2 {
  const source = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  return {
    id: 'playbook-1',
    name: 'Resource playbook',
    description: '',
    revision: 3,
    origin: 'user',
    sourceTemplateId: null,
    sourceV1: null,
    createdAt: '2026-08-25T10:00:00.000Z',
    updatedAt: '2026-08-25T10:00:00.000Z',
    policy: {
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
                    id: 'review-home',
                    kind: 'skill' as const,
                    selector: {
                      scope: 'global' as const,
                      executionHost: { kind: 'run-host' as const },
                      provider: 'codex',
                      logicalKey: 'review',
                      sourceHint: 'home-codex'
                    },
                    required: true,
                    approval: 'inherit' as const,
                    inputs: [
                      {
                        name: 'credential',
                        value: { kind: 'literal' as const, value: 'private-input-value' }
                      }
                    ]
                  },
                  {
                    id: 'review-plugin',
                    kind: 'skill' as const,
                    selector: {
                      scope: 'global' as const,
                      executionHost: { kind: 'run-host' as const },
                      provider: 'codex',
                      logicalKey: 'review',
                      sourceHint: 'plugin-codex'
                    },
                    required: false,
                    approval: 'always' as const,
                    inputs: []
                  }
                ]
              : []
        }))
      }
    }
  }
}

describe('orchestration resource binding references', () => {
  it('returns active references without resource input values', () => {
    const references = findOrchestrationResourceBindingReferences({
      query: { kind: 'skill', provider: 'codex', logicalKey: 'review' },
      playbooks: [playbook()],
      assignments: [
        {
          scope: { kind: 'project', projectId: 'project-1' },
          playbookId: 'playbook-1',
          playbookRevision: 3,
          activatedAt: '2026-08-25T10:00:00.000Z',
          updatedAt: '2026-08-25T10:00:00.000Z'
        }
      ]
    })

    expect(references).toHaveLength(2)
    expect(references[0]).toMatchObject({
      playbookId: 'playbook-1',
      bindingId: 'review-home',
      inputNames: ['credential'],
      activeScopes: [{ kind: 'project', projectId: 'project-1' }]
    })
    expect(JSON.stringify(references)).not.toContain('private-input-value')
  })

  it('uses source hints to disambiguate same-name resources', () => {
    const references = findOrchestrationResourceBindingReferences({
      query: {
        kind: 'skill',
        provider: 'codex',
        logicalKey: 'review',
        sourceHint: 'plugin-codex'
      },
      playbooks: [playbook()],
      assignments: []
    })

    expect(references.map((reference) => reference.bindingId)).toEqual(['review-plugin'])
  })
})
