import type {
  EffectiveOrchestrationPlaybook,
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookScope
} from '../../../../../shared/orchestration-playbook-types'
import type { OrchestrationDb } from '../orchestration-db'
import { OrchestrationError } from '../../orchestration-error'
import {
  assertExpectedRevision,
  assignmentFromRow,
  scopeKeyFor,
  type AssignmentRow
} from './playbook-records'

export function listOrchestrationPlaybookAssignments(
  this: OrchestrationDb
): OrchestrationPlaybookAssignment[] {
  const rows = this.db
    .prepare(
      'SELECT * FROM orchestration_playbook_assignments ORDER BY scope_kind, project_id COLLATE NOCASE'
    )
    .all() as unknown as AssignmentRow[]
  return rows.map(assignmentFromRow)
}

export function setOrchestrationPlaybookAssignment(
  this: OrchestrationDb,
  params: {
    scope: OrchestrationPlaybookScope
    playbookId: string
    expectedRevision?: number
  }
): OrchestrationPlaybookAssignment {
  this.db.exec('BEGIN IMMEDIATE')
  try {
    const playbook = this.getOrchestrationPlaybook(params.playbookId)
    if (!playbook) {
      throw new OrchestrationError(
        'playbook_not_found',
        `Playbook ${params.playbookId} was not found.`
      )
    }
    assertExpectedRevision(playbook, params.expectedRevision, 'activating')
    const scopeKey = scopeKeyFor(params.scope)
    const projectId = params.scope.kind === 'project' ? params.scope.projectId.trim() : null
    this.db
      .prepare(
        `INSERT INTO orchestration_playbook_assignments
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
  return this.getOrchestrationPlaybookAssignment(params.scope) as OrchestrationPlaybookAssignment
}

export function clearOrchestrationPlaybookAssignment(
  this: OrchestrationDb,
  scope: OrchestrationPlaybookScope
): boolean {
  return (
    this.db
      .prepare('DELETE FROM orchestration_playbook_assignments WHERE scope_key = ?')
      .run(scopeKeyFor(scope)).changes > 0
  )
}

export function getOrchestrationPlaybookAssignment(
  this: OrchestrationDb,
  scope: OrchestrationPlaybookScope
): OrchestrationPlaybookAssignment | undefined {
  const row = this.db
    .prepare('SELECT * FROM orchestration_playbook_assignments WHERE scope_key = ?')
    .get(scopeKeyFor(scope)) as AssignmentRow | undefined
  return row ? assignmentFromRow(row) : undefined
}

export function resolveEffectiveOrchestrationPlaybook(
  this: OrchestrationDb,
  params: { projectId?: string; explicitPlaybookId?: string; expectedRevision?: number } = {}
): EffectiveOrchestrationPlaybook | undefined {
  if (params.explicitPlaybookId) {
    const playbook = this.getOrchestrationPlaybook(params.explicitPlaybookId)
    if (!playbook) {
      throw new OrchestrationError(
        'playbook_not_found',
        `Playbook ${params.explicitPlaybookId} was not found.`
      )
    }
    assertExpectedRevision(playbook, params.expectedRevision, 'starting the Run')
    const scope: OrchestrationPlaybookScope = params.projectId?.trim()
      ? { kind: 'project', projectId: params.projectId.trim() }
      : { kind: 'global' }
    return { source: 'explicit', scope, playbook }
  }

  const candidates: OrchestrationPlaybookScope[] = []
  if (params.projectId?.trim()) {
    candidates.push({ kind: 'project', projectId: params.projectId.trim() })
  }
  candidates.push({ kind: 'global' })
  for (const scope of candidates) {
    const assignment = this.getOrchestrationPlaybookAssignment(scope)
    if (!assignment) {
      continue
    }
    const playbook = this.getOrchestrationPlaybook(assignment.playbookId)
    if (!playbook) {
      throw new OrchestrationError(
        'policy_unreadable',
        `The ${scope.kind} playbook assignment references a missing saved playbook. Deactivate or replace this assignment before starting a Run.`
      )
    }
    if (playbook.revision !== assignment.playbookRevision) {
      throw new OrchestrationError(
        'policy_unreadable',
        `The ${scope.kind} playbook assignment revision is inconsistent. Save or reactivate the playbook before starting a Run.`
      )
    }
    // Manual playbooks are available for explicit Run selection but never bind
    // merely because a Global or Project assignment still points at them.
    if (playbook.policy.activation === 'manual') {
      continue
    }
    return { source: scope.kind, scope, playbook }
  }
  return undefined
}

export type OrchestrationPlaybookAssignmentStoreMethods = {
  listOrchestrationPlaybookAssignments: typeof listOrchestrationPlaybookAssignments
  setOrchestrationPlaybookAssignment: typeof setOrchestrationPlaybookAssignment
  clearOrchestrationPlaybookAssignment: typeof clearOrchestrationPlaybookAssignment
  getOrchestrationPlaybookAssignment: typeof getOrchestrationPlaybookAssignment
  resolveEffectiveOrchestrationPlaybook: typeof resolveEffectiveOrchestrationPlaybook
}

export function attachOrchestrationPlaybookAssignmentStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listOrchestrationPlaybookAssignments,
    setOrchestrationPlaybookAssignment,
    clearOrchestrationPlaybookAssignment,
    getOrchestrationPlaybookAssignment,
    resolveEffectiveOrchestrationPlaybook
  })
}
