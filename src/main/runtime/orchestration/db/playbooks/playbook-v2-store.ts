import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookV2,
  UnreadableOrchestrationPlaybook
} from '../../../../../shared/orchestration-playbook-types'
import { getBuiltInOrchestrationPlaybook } from '../../../../../shared/orchestration-playbook-catalog'
import { OrchestrationError } from '../../orchestration-error'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'
import { parseAndValidatePolicyV2, playbookV2FromRow, type PlaybookV2Row } from './playbook-records'

export function listOrchestrationPlaybooksV2(this: OrchestrationDb): OrchestrationPlaybookV2[] {
  return listPlaybookV2Rows(this).flatMap((row) => {
    try {
      return [playbookV2FromRow(row)]
    } catch {
      return []
    }
  })
}

export function listUnreadableOrchestrationPlaybooksV2(
  this: OrchestrationDb
): UnreadableOrchestrationPlaybook[] {
  return listPlaybookV2Rows(this).flatMap((row) => {
    try {
      playbookV2FromRow(row)
      return []
    } catch (error) {
      return [
        {
          id: row.id,
          name: row.name,
          description: row.description,
          revision: row.revision,
          sourceTemplateId: row.source_template_id,
          errorCode: 'policy_unreadable' as const,
          error: error instanceof Error ? error.message : 'Saved v2 playbook policy is unreadable.',
          createdAt: row.created_at,
          updatedAt: row.updated_at
        }
      ]
    }
  })
}

function listPlaybookV2Rows(db: OrchestrationDb): PlaybookV2Row[] {
  return db.db
    .prepare(
      'SELECT * FROM orchestration_playbooks_v2 ORDER BY updated_at DESC, name COLLATE NOCASE'
    )
    .all() as unknown as PlaybookV2Row[]
}

export function getOrchestrationPlaybookV2(
  this: OrchestrationDb,
  id: string
): OrchestrationPlaybookV2 | undefined {
  const row = this.db.prepare('SELECT * FROM orchestration_playbooks_v2 WHERE id = ?').get(id) as
    | PlaybookV2Row
    | undefined
  return row ? playbookV2FromRow(row) : undefined
}

export function saveOrchestrationPlaybookV2(
  this: OrchestrationDb,
  params: {
    id?: string
    expectedRevision: number
    name: string
    description?: string
    sourceTemplateId?: string | null
    sourceV1?: { playbookId: string; playbookRevision: number } | null
    policy: OrchestrationPlaybookPolicyV2
  }
): OrchestrationPlaybookV2 {
  const name = params.name.trim()
  const description = params.description?.trim() ?? ''
  if (!name || name.length > 160) {
    throw new OrchestrationError('invalid_argument', 'Playbook name must be 1–160 characters.')
  }
  if (description.length > 2_000) {
    throw new OrchestrationError('invalid_argument', 'Playbook description is too long.')
  }
  const policy = parseAndValidatePolicyV2(params.policy)
  if (params.sourceTemplateId && !getBuiltInOrchestrationPlaybook(params.sourceTemplateId)) {
    throw new OrchestrationError(
      'playbook_template_not_found',
      `Unknown built-in playbook: ${params.sourceTemplateId}`
    )
  }
  const id = params.id ?? generateId('playbook_v2')

  this.db.exec('BEGIN IMMEDIATE')
  try {
    const existing = this.db
      .prepare('SELECT * FROM orchestration_playbooks_v2 WHERE id = ?')
      .get(id) as PlaybookV2Row | undefined
    if (params.id && !existing) {
      throw new OrchestrationError('playbook_not_found', `Playbook not found: ${id}`)
    }
    if (!params.id && params.expectedRevision !== 0) {
      throw revisionConflict(id, params.expectedRevision, 0)
    }
    if (existing && params.expectedRevision !== existing.revision) {
      throw revisionConflict(id, params.expectedRevision, existing.revision)
    }
    if (!existing && this.getOrchestrationPlaybook(id)) {
      throw new OrchestrationError(
        'playbook_revision_conflict',
        `Playbook ID ${id} is already used by a v1 playbook.`
      )
    }
    if (params.sourceV1) {
      const source = this.db
        .prepare('SELECT revision FROM orchestration_playbooks WHERE id = ?')
        .get(params.sourceV1.playbookId) as { revision: number } | undefined
      if (!source || source.revision !== params.sourceV1.playbookRevision) {
        throw revisionConflict(
          params.sourceV1.playbookId,
          params.sourceV1.playbookRevision,
          source?.revision ?? 0
        )
      }
    }
    if (
      hasFixedProjectBinding(policy) &&
      this.db
        .prepare(
          "SELECT 1 FROM orchestration_playbook_assignments_v2 WHERE playbook_id = ? AND scope_kind = 'global'"
        )
        .get(id)
    ) {
      throw new OrchestrationError(
        'invalid_argument',
        'A globally assigned playbook cannot add fixed-project resource bindings.'
      )
    }
    const revision = existing ? existing.revision + 1 : 1
    const sourceV1 = params.sourceV1 === undefined ? sourceV1FromRow(existing) : params.sourceV1
    if (existing) {
      this.db
        .prepare(
          `UPDATE orchestration_playbooks_v2
             SET name = ?, description = ?, revision = ?, source_template_id = ?,
                 source_v1_playbook_id = ?, source_v1_playbook_revision = ?,
                 policy_json = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          name,
          description,
          revision,
          params.sourceTemplateId === undefined
            ? existing.source_template_id
            : params.sourceTemplateId,
          sourceV1?.playbookId ?? null,
          sourceV1?.playbookRevision ?? null,
          JSON.stringify(policy),
          id
        )
      this.db
        .prepare(
          `UPDATE orchestration_playbook_assignments_v2
             SET playbook_revision = ?, updated_at = datetime('now')
           WHERE playbook_id = ?`
        )
        .run(revision, id)
    } else {
      this.db
        .prepare(
          `INSERT INTO orchestration_playbooks_v2
             (id, name, description, revision, source_template_id,
              source_v1_playbook_id, source_v1_playbook_revision, policy_json)
           VALUES (?, ?, ?, 1, ?, ?, ?, ?)`
        )
        .run(
          id,
          name,
          description,
          params.sourceTemplateId ?? null,
          sourceV1?.playbookId ?? null,
          sourceV1?.playbookRevision ?? null,
          JSON.stringify(policy)
        )
    }
    this.db.exec('COMMIT')
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
  return this.getOrchestrationPlaybookV2(id) as OrchestrationPlaybookV2
}

export function deleteOrchestrationPlaybookV2(
  this: OrchestrationDb,
  params: { id: string; expectedRevision: number }
): boolean {
  this.db.exec('BEGIN IMMEDIATE')
  try {
    const existing = this.db
      .prepare('SELECT revision FROM orchestration_playbooks_v2 WHERE id = ?')
      .get(params.id) as { revision: number } | undefined
    if (!existing) {
      this.db.exec('COMMIT')
      return false
    }
    if (existing.revision !== params.expectedRevision) {
      throw revisionConflict(params.id, params.expectedRevision, existing.revision)
    }
    this.db
      .prepare('DELETE FROM orchestration_playbook_assignments_v2 WHERE playbook_id = ?')
      .run(params.id)
    this.db.prepare('DELETE FROM orchestration_playbooks_v2 WHERE id = ?').run(params.id)
    this.db.exec('COMMIT')
    return true
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
}

function sourceV1FromRow(row: PlaybookV2Row | undefined) {
  return row?.source_v1_playbook_id && row.source_v1_playbook_revision
    ? {
        playbookId: row.source_v1_playbook_id,
        playbookRevision: row.source_v1_playbook_revision
      }
    : null
}

function hasFixedProjectBinding(policy: OrchestrationPlaybookPolicyV2): boolean {
  return policy.workflow.stages.some((stage) =>
    stage.resourceBindings.some((binding) => binding.selector.scope === 'fixed-project')
  )
}

function revisionConflict(id: string, expected: number, actual: number): OrchestrationError {
  return new OrchestrationError(
    'playbook_revision_conflict',
    `Playbook ${id} changed from revision ${expected} to ${actual}. Reload before saving.`
  )
}

export type OrchestrationPlaybookV2StoreMethods = {
  listOrchestrationPlaybooksV2: typeof listOrchestrationPlaybooksV2
  listUnreadableOrchestrationPlaybooksV2: typeof listUnreadableOrchestrationPlaybooksV2
  getOrchestrationPlaybookV2: typeof getOrchestrationPlaybookV2
  saveOrchestrationPlaybookV2: typeof saveOrchestrationPlaybookV2
  deleteOrchestrationPlaybookV2: typeof deleteOrchestrationPlaybookV2
}

export function attachOrchestrationPlaybookV2Store(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listOrchestrationPlaybooksV2,
    listUnreadableOrchestrationPlaybooksV2,
    getOrchestrationPlaybookV2,
    saveOrchestrationPlaybookV2,
    deleteOrchestrationPlaybookV2
  })
}
