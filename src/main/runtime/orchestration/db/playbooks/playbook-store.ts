import { getBuiltInOrchestrationPlaybook } from '../../../../../shared/orchestration-playbook-catalog'
import type {
  OrchestrationPlaybook,
  OrchestrationPlaybookPolicy,
  UnreadableOrchestrationPlaybook
} from '../../../../../shared/orchestration-playbook-types'
import { OrchestrationError } from '../../orchestration-error'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'
import { parseAndValidatePolicy, playbookFromRow, type PlaybookRow } from './playbook-records'

export function listOrchestrationPlaybooks(this: OrchestrationDb): OrchestrationPlaybook[] {
  return listPlaybookRows(this).flatMap((row) => {
    try {
      return [playbookFromRow(row)]
    } catch {
      return []
    }
  })
}

export function listUnreadableOrchestrationPlaybooks(
  this: OrchestrationDb
): UnreadableOrchestrationPlaybook[] {
  return listPlaybookRows(this).flatMap((row) => {
    try {
      playbookFromRow(row)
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
          error: error instanceof Error ? error.message : 'Saved playbook policy is unreadable.',
          createdAt: row.created_at,
          updatedAt: row.updated_at
        }
      ]
    }
  })
}

function listPlaybookRows(db: OrchestrationDb): PlaybookRow[] {
  return db.db
    .prepare('SELECT * FROM orchestration_playbooks ORDER BY updated_at DESC, name COLLATE NOCASE')
    .all() as unknown as PlaybookRow[]
}

export function getOrchestrationPlaybook(
  this: OrchestrationDb,
  id: string
): OrchestrationPlaybook | undefined {
  const row = this.db.prepare('SELECT * FROM orchestration_playbooks WHERE id = ?').get(id) as
    | PlaybookRow
    | undefined
  return row ? playbookFromRow(row) : undefined
}

export function saveOrchestrationPlaybook(
  this: OrchestrationDb,
  params: {
    id?: string
    expectedRevision?: number
    name: string
    description?: string
    sourceTemplateId?: string | null
    policy: OrchestrationPlaybookPolicy
  }
): OrchestrationPlaybook {
  const name = params.name.trim()
  const description = params.description?.trim() ?? ''
  if (!name || name.length > 160) {
    throw new Error('Playbook name must be 1–160 characters.')
  }
  if (description.length > 2_000) {
    throw new Error('Playbook description is too long.')
  }
  const policy = parseAndValidatePolicy(params.policy)
  if (params.sourceTemplateId && !getBuiltInOrchestrationPlaybook(params.sourceTemplateId)) {
    throw new OrchestrationError(
      'playbook_template_not_found',
      `Unknown built-in playbook: ${params.sourceTemplateId}`
    )
  }

  const id = params.id ?? generateId('playbook')
  this.db.exec('BEGIN IMMEDIATE')
  try {
    const existing = this.db
      .prepare('SELECT * FROM orchestration_playbooks WHERE id = ?')
      .get(id) as PlaybookRow | undefined
    if (params.id && !existing) {
      throw new OrchestrationError('playbook_not_found', `Playbook not found: ${id}`)
    }
    if (
      existing &&
      params.expectedRevision !== undefined &&
      params.expectedRevision !== existing.revision
    ) {
      throw new OrchestrationError(
        'playbook_revision_conflict',
        `Playbook ${id} changed from revision ${params.expectedRevision} to ${existing.revision}. Reload before saving.`
      )
    }
    const revision = existing ? existing.revision + 1 : 1
    const policyJson = JSON.stringify(policy)
    if (existing) {
      this.db
        .prepare(
          `UPDATE orchestration_playbooks
             SET name = ?, description = ?, revision = ?, source_template_id = ?,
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
          policyJson,
          id
        )
      this.db
        .prepare(
          `UPDATE orchestration_playbook_assignments
             SET playbook_revision = ?, updated_at = datetime('now')
           WHERE playbook_id = ?`
        )
        .run(revision, id)
    } else {
      this.db
        .prepare(
          `INSERT INTO orchestration_playbooks
             (id, name, description, revision, source_template_id, policy_json)
           VALUES (?, ?, ?, 1, ?, ?)`
        )
        .run(id, name, description, params.sourceTemplateId ?? null, policyJson)
    }
    this.db.exec('COMMIT')
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
  return this.getOrchestrationPlaybook(id) as OrchestrationPlaybook
}

export function deleteOrchestrationPlaybook(
  this: OrchestrationDb,
  params: { id: string; expectedRevision?: number }
): boolean {
  this.db.exec('BEGIN IMMEDIATE')
  try {
    const existing = this.db
      .prepare('SELECT revision FROM orchestration_playbooks WHERE id = ?')
      .get(params.id) as { revision: number } | undefined
    if (!existing) {
      this.db.exec('COMMIT')
      return false
    }
    if (params.expectedRevision !== undefined && params.expectedRevision !== existing.revision) {
      throw new Error(`Playbook ${params.id} changed. Reload before deleting.`)
    }
    this.db
      .prepare('DELETE FROM orchestration_playbook_assignments WHERE playbook_id = ?')
      .run(params.id)
    this.db.prepare('DELETE FROM orchestration_playbooks WHERE id = ?').run(params.id)
    this.db.exec('COMMIT')
    return true
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
}

export type OrchestrationPlaybookStoreMethods = {
  listOrchestrationPlaybooks: typeof listOrchestrationPlaybooks
  listUnreadableOrchestrationPlaybooks: typeof listUnreadableOrchestrationPlaybooks
  getOrchestrationPlaybook: typeof getOrchestrationPlaybook
  saveOrchestrationPlaybook: typeof saveOrchestrationPlaybook
  deleteOrchestrationPlaybook: typeof deleteOrchestrationPlaybook
}

export function attachOrchestrationPlaybookStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    listOrchestrationPlaybooks,
    listUnreadableOrchestrationPlaybooks,
    getOrchestrationPlaybook,
    saveOrchestrationPlaybook,
    deleteOrchestrationPlaybook
  })
}
