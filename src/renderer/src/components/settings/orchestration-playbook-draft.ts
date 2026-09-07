import type {
  OrchestrationPlaybook,
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookPolicyAny,
  OrchestrationPlaybookPolicy,
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope,
  OrchestrationPlaybookTemplate,
  OrchestrationPlaybookV2,
  StageResourceBinding
} from '../../../../shared/orchestration-playbook-types'
import type {
  OrchestrationPlaybookSaveInput,
  OrchestrationPlaybookSaveV2Input
} from '@/runtime/orchestration-playbook-client'

export type OrchestrationPlaybookDraft = {
  id?: string
  revision?: number
  name: string
  description: string
  sourceTemplateId: string | null
  sourceV1: OrchestrationPlaybookV2['sourceV1']
  policy: OrchestrationPlaybookPolicyAny
}

export type SavedOrchestrationPlaybook = OrchestrationPlaybook | OrchestrationPlaybookV2
export type PlaybookWorker = OrchestrationPlaybookPolicyAny['workers'][number]
export type PlaybookStage =
  | OrchestrationPlaybookPolicy['workflow']['stages'][number]
  | OrchestrationPlaybookPolicyV2['workflow']['stages'][number]
export type PlaybookStageV2 = OrchestrationPlaybookPolicyV2['workflow']['stages'][number]

export function clonePlaybookPolicy<T extends OrchestrationPlaybookPolicyAny>(policy: T): T {
  return structuredClone(policy)
}

export function createPlaybookDraft(
  playbook: SavedOrchestrationPlaybook | OrchestrationPlaybookTemplate
): OrchestrationPlaybookDraft {
  return {
    ...(playbook.origin === 'user' ? { id: playbook.id, revision: playbook.revision } : {}),
    name: playbook.name,
    description: playbook.description,
    sourceTemplateId: playbook.sourceTemplateId,
    sourceV1: 'sourceV1' in playbook ? playbook.sourceV1 : null,
    policy: clonePlaybookPolicy(playbook.policy)
  }
}

export function draftToSaveInput(
  draft: OrchestrationPlaybookDraft
): OrchestrationPlaybookSaveInput {
  if (draft.policy.schemaVersion !== 1) {
    throw new Error('A v2 playbook must use the v2 save contract.')
  }
  return {
    ...(draft.id ? { id: draft.id } : {}),
    ...(draft.revision ? { expectedRevision: draft.revision } : {}),
    name: draft.name.trim(),
    description: draft.description.trim(),
    sourceTemplateId: draft.sourceTemplateId,
    policy: clonePlaybookPolicy(draft.policy)
  }
}

export function draftToSaveV2Input(
  draft: OrchestrationPlaybookDraft
): OrchestrationPlaybookSaveV2Input {
  if (draft.policy.schemaVersion !== 2) {
    throw new Error('A v1 playbook must use the v1 save contract.')
  }
  return {
    ...(draft.id ? { id: draft.id } : {}),
    expectedRevision: draft.revision ?? 0,
    name: draft.name.trim(),
    description: draft.description.trim(),
    sourceTemplateId: draft.sourceTemplateId,
    policy: clonePlaybookPolicy(draft.policy)
  }
}

export function isPlaybookDraftDirty(
  draft: OrchestrationPlaybookDraft,
  saved: SavedOrchestrationPlaybook | undefined
): boolean {
  if (!saved) {
    return true
  }
  return (
    draft.name !== saved.name ||
    draft.description !== saved.description ||
    draft.sourceTemplateId !== saved.sourceTemplateId ||
    JSON.stringify(draft.policy) !== JSON.stringify(saved.policy)
  )
}

export function scopeToValue(scope: OrchestrationPlaybookScope): string {
  return scope.kind === 'global' ? 'global' : `project:${scope.projectId}`
}

export function valueToScope(value: string): OrchestrationPlaybookScope {
  return value.startsWith('project:')
    ? { kind: 'project', projectId: value.slice('project:'.length) }
    : { kind: 'global' }
}

export function scopesEqual(
  left: OrchestrationPlaybookScope,
  right: OrchestrationPlaybookScope
): boolean {
  return (
    left.kind === right.kind &&
    (left.kind === 'global' || (right.kind === 'project' && left.projectId === right.projectId))
  )
}

export function getScopeAssignment(
  assignments: readonly OrchestrationPlaybookAssignment[],
  scope: OrchestrationPlaybookScope
): OrchestrationPlaybookAssignment | undefined {
  return assignments.find((assignment) => scopesEqual(assignment.scope, scope))
}

export function updateDraftPolicy(
  draft: OrchestrationPlaybookDraft,
  policy: OrchestrationPlaybookPolicy
): OrchestrationPlaybookDraft {
  return { ...draft, policy }
}

export function linesToValues(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

export function createStage(
  stages: readonly PlaybookStage[],
  schemaVersion: OrchestrationPlaybookPolicyAny['schemaVersion'] = 1
): PlaybookStage {
  let suffix = stages.length + 1
  while (stages.some((stage) => stage.id === `stage-${suffix}`)) {
    suffix += 1
  }
  const stage: OrchestrationPlaybookPolicy['workflow']['stages'][number] = {
    id: `stage-${suffix}`,
    name: `${suffix}단계`,
    agent: 'codex',
    mode: 'implementation',
    dependsOn: []
  }
  return schemaVersion === 2
    ? {
        ...stage,
        requiredAccess: 'write',
        pathClaims: { read: [], write: [] },
        resourceBindings: []
      }
    : stage
}

export function reorderStage(
  stages: readonly PlaybookStage[],
  index: number,
  offset: -1 | 1
): PlaybookStage[] {
  const destination = index + offset
  if (index < 0 || destination < 0 || destination >= stages.length) {
    return [...stages]
  }
  const next = [...stages]
  ;[next[index], next[destination]] = [next[destination], next[index]]
  return next
}

export function isPlaybookStageV2(stage: PlaybookStage): stage is PlaybookStageV2 {
  return 'resourceBindings' in stage
}

export function isSavedPlaybookV2(
  playbook: SavedOrchestrationPlaybook
): playbook is OrchestrationPlaybookV2 {
  return playbook.policy.schemaVersion === 2
}

export function createResourceBinding(
  bindings: readonly StageResourceBinding[],
  kind: StageResourceBinding['kind']
): StageResourceBinding {
  let suffix = bindings.length + 1
  while (bindings.some((binding) => binding.id === `${kind}-${suffix}`)) {
    suffix += 1
  }
  return {
    id: `${kind}-${suffix}`,
    kind,
    selector: {
      scope: 'run-project',
      executionHost: { kind: 'run-host' },
      provider: kind === 'skill' ? 'codex' : 'claude',
      logicalKey: ''
    },
    required: true,
    approval: 'inherit',
    inputs: []
  }
}
