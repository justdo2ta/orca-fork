import { describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import type {
  OrchestrationPlaybook,
  OrchestrationPlaybookAssignment
} from '../../../../shared/orchestration-playbook-types'
import {
  createPlaybookDraft,
  createStage,
  getScopeAssignment,
  isPlaybookDraftDirty,
  reorderStage,
  scopeToValue,
  valueToScope
} from './orchestration-playbook-draft'

function savedPlaybook(id: string, name: string): OrchestrationPlaybook {
  const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]
  return {
    ...template,
    id,
    name,
    origin: 'user',
    sourceTemplateId: template.id,
    createdAt: '2026-08-24T00:00:00.000Z',
    updatedAt: '2026-08-24T00:00:00.000Z'
  }
}

function assignment(
  playbook: OrchestrationPlaybook,
  scope: OrchestrationPlaybookAssignment['scope']
): OrchestrationPlaybookAssignment {
  return {
    scope,
    playbookId: playbook.id,
    playbookRevision: playbook.revision,
    activatedAt: '2026-08-24T00:00:00.000Z',
    updatedAt: '2026-08-24T00:00:00.000Z'
  }
}

describe('orchestration playbook draft helpers', () => {
  it('round-trips global and project scope values', () => {
    expect(valueToScope(scopeToValue({ kind: 'global' }))).toEqual({ kind: 'global' })
    expect(valueToScope(scopeToValue({ kind: 'project', projectId: 'project-1' }))).toEqual({
      kind: 'project',
      projectId: 'project-1'
    })
  })

  it('finds only the assignment directly attached to a scope', () => {
    const global = savedPlaybook('global-policy', 'Global')
    const project = savedPlaybook('project-policy', 'Project')
    const assignments = [
      assignment(global, { kind: 'global' }),
      assignment(project, { kind: 'project', projectId: 'project-1' })
    ]

    expect(
      getScopeAssignment(assignments, { kind: 'project', projectId: 'project-1' })
    ).toMatchObject({ playbookId: project.id })
    expect(
      getScopeAssignment(assignments, { kind: 'project', projectId: 'project-2' })
    ).toBeUndefined()
    expect(getScopeAssignment(assignments, { kind: 'global' })).toMatchObject({
      playbookId: global.id
    })
  })

  it('detects edits without mutating the saved policy', () => {
    const saved = savedPlaybook('saved-1', 'Saved')
    const draft = createPlaybookDraft(saved)

    expect(isPlaybookDraftDirty(draft, saved)).toBe(false)
    draft.policy.workflow.maxParallel = 1
    expect(isPlaybookDraftDirty(draft, saved)).toBe(true)
    expect(saved.policy.workflow.maxParallel).toBe(2)
  })

  it('creates a unique stage id after gaps and collisions', () => {
    const stages = [
      { ...createStage([]), id: 'stage-3' },
      { ...createStage([]), id: 'stage-4' }
    ]
    expect(createStage(stages).id).toBe('stage-5')
  })

  it('reorders workflow stages without changing their dependency ids', () => {
    const stages = [
      { ...createStage([]), id: 'plan', dependsOn: [] },
      { ...createStage([]), id: 'review', dependsOn: ['plan'] }
    ]

    expect(reorderStage(stages, 1, -1).map((stage) => stage.id)).toEqual(['review', 'plan'])
    expect(reorderStage(stages, 1, -1)[0].dependsOn).toEqual(['plan'])
    expect(reorderStage(stages, 0, -1)).toEqual(stages)
  })
})
