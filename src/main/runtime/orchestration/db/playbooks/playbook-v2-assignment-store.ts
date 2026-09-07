import type {
  EffectiveOrchestrationPlaybookAny,
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookScope
} from '../../../../../shared/orchestration-playbook-types'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import {
  assertExpectedRevision,
  assignmentFromRow,
  scopeKeyFor,
  type AssignmentRow
} from './playbook-records'

export function listOrchestrationPlaybookAssignmentsV2(
  this: OrchestrationDb
): OrchestrationPlaybookAssignment[] {
  return (
    this.db
      .prepare(
        'SELECT * FROM orchestration_playbook_assignments_v2 ORDER BY scope_kind, project_id COLLATE NOCASE'
      )
      .all() as unknown as AssignmentRow[]
  ).map(assignmentFromRow)
}

export function setOrchestrationPlaybookAssignmentV2(
  this: OrchestrationDb,
  params: {
    scope: OrchestrationPlaybookScope
    playbookId: string
    expectedRevision: number
  }
): OrchestrationPlaybookAssignment {
  this.db.exec('BEGIN IMMEDIATE')
  try {
    const playbook = this.getOrchestrationPlaybookV2(params.playbookId)
    if (!playbook) {
      throw new OrchestrationError(
        'playbook_not_found',
        `Playbook ${params.playbookId} was not found.`
      )
    }
    assertExpectedRevision(playbook, params.expectedRevision, 'activating')
    if (
      params.scope.kind === 'global' &&
      playbook.policy.workflow.stages.some((stage) =>
        stage.resourceBindings.some((binding) => binding.selector.scope === 'fixed-project')
      )
    ) {
      throw new OrchestrationError(
        'invalid_argument',
        'A playbook with fixed-project resource bindings can only be assigned to a project.'
      )
    }
    const scopeKey = scopeKeyFor(params.scope)
    const projectId = params.scope.kind === 'project' ? params.scope.projectId.trim() : null
    this.db
      .prepare(
        `INSERT INTO orchestration_playbook_assignments_v2
           (scope_key, scope_kind, project_id, playbook_id, playbook_revision)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(scope_key) DO UPDATE SET
           playbook_id = excluded.playbook_id,
           playbook_revision = excluded.playbook_revision,
           activated_at = datetime('now'),
           updated_at = datetime('now')`
      )
      .run(scopeKey, params.scope.kind, projectId, playbook.id, playbook.revision)
    this.db.exec('COMMIT')
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
  return this.getOrchestrationPlaybookAssignmentV2(params.scope) as OrchestrationPlaybookAssignment
}

export function clearOrchestrationPlaybookAssignmentV2(
  this: OrchestrationDb,
  scope: OrchestrationPlaybookScope
): boolean {
  return (
    this.db
      .prepare('DELETE FROM orchestration_playbook_assignments_v2 WHERE scope_key = ?')
      .run(scopeKeyFor(scope)).changes > 0
  )
}

export function getOrchestrationPlaybookAssignmentV2(
  this: OrchestrationDb,
  scope: OrchestrationPlaybookScope
): OrchestrationPlaybookAssignment | undefined {
  const row = this.db
    .prepare('SELECT * FROM orchestration_playbook_assignments_v2 WHERE scope_key = ?')
    .get(scopeKeyFor(scope)) as AssignmentRow | undefined
  return row ? assignmentFromRow(row) : undefined
}

export function resolveEffectiveOrchestrationPlaybookAny(
  this: OrchestrationDb,
  params: { projectId?: string; explicitPlaybookId?: string; expectedRevision?: number } = {}
): EffectiveOrchestrationPlaybookAny | undefined {
  if (params.explicitPlaybookId) {
    const v2 = this.getOrchestrationPlaybookV2(params.explicitPlaybookId)
    if (!v2) {
      return this.resolveEffectiveOrchestrationPlaybook(params)
    }
    assertExpectedRevision(v2, params.expectedRevision, 'starting the Run')
    if (
      !params.projectId?.trim() &&
      v2.policy.workflow.stages.some((stage) =>
        stage.resourceBindings.some((binding) => binding.selector.scope === 'fixed-project')
      )
    ) {
      throw new OrchestrationError(
        'invalid_argument',
        'A playbook with fixed-project resource bindings requires a Run project.'
      )
    }
    return {
      source: 'explicit',
      scope: params.projectId?.trim()
        ? { kind: 'project', projectId: params.projectId.trim() }
        : { kind: 'global' },
      playbook: v2
    }
  }

  const scopes: OrchestrationPlaybookScope[] = []
  if (params.projectId?.trim()) {
    scopes.push({ kind: 'project', projectId: params.projectId.trim() })
  }
  scopes.push({ kind: 'global' })
  for (const scope of scopes) {
    const assignment = this.getOrchestrationPlaybookAssignmentV2(scope)
    if (assignment) {
      const playbook = this.getOrchestrationPlaybookV2(assignment.playbookId)
      if (!playbook || playbook.revision !== assignment.playbookRevision) {
        throw new OrchestrationError(
          'policy_unreadable',
          `The ${scope.kind} v2 playbook assignment is missing or has an inconsistent revision.`
        )
      }
      if (playbook.policy.activation !== 'manual') {
        return { source: scope.kind, scope, playbook }
      }
      continue
    }
    const v1 = this.getOrchestrationPlaybookAssignment(scope)
    if (!v1) {
      continue
    }
    const playbook = this.getOrchestrationPlaybook(v1.playbookId)
    if (!playbook || playbook.revision !== v1.playbookRevision) {
      throw new OrchestrationError(
        'policy_unreadable',
        `The ${scope.kind} v1 playbook assignment is missing or has an inconsistent revision.`
      )
    }
    if (playbook.policy.activation !== 'manual') {
      return { source: scope.kind, scope, playbook }
    }
  }
  return undefined
}

export type OrchestrationPlaybookV2AssignmentStoreMethods = {
  listOrchestrationPlaybookAssignmentsV2: typeof listOrchestrationPlaybookAssignmentsV2
  setOrchestrationPlaybookAssignmentV2: typeof setOrchestrationPlaybookAssignmentV2
  clearOrchestrationPlaybookAssignmentV2: typeof clearOrchestrationPlaybookAssignmentV2
  getOrchestrationPlaybookAssignmentV2: typeof getOrchestrationPlaybookAssignmentV2
  resolveEffectiveOrchestrationPlaybookAny: typeof resolveEffectiveOrchestrationPlaybookAny
}

export function attachOrchestrationPlaybookV2AssignmentStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listOrchestrationPlaybookAssignmentsV2,
    setOrchestrationPlaybookAssignmentV2,
    clearOrchestrationPlaybookAssignmentV2,
    getOrchestrationPlaybookAssignmentV2,
    resolveEffectiveOrchestrationPlaybookAny
  })
}
