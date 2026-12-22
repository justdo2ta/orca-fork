import type Database from '../../../../sqlite/sync-database'
import { createPlaybookTablesSql } from './create-playbook-tables-sql'
import { createPlaybookV2TablesSql } from './create-playbook-v2-tables-sql'
import { createTeamTablesSql } from './create-team-tables-sql'

const ADDED_COLUMNS = [
  ['orchestration_run_policy_snapshots', 'policy_schema_version', 'INTEGER NOT NULL DEFAULT 1'],
  ['orchestration_run_policy_snapshots', 'source_v1_playbook_id', 'TEXT'],
  ['orchestration_run_policy_snapshots', 'source_v1_playbook_revision', 'INTEGER'],
  ['tasks', 'stage_id', 'TEXT'],
  ['dispatch_contexts', 'attempt_index', 'INTEGER'],
  ['dispatch_contexts', 'handoff_reason', 'TEXT']
] as const

/** 포크 전용 스키마. upstream의 user_version과 번호가 겹치지 않도록 열 때마다 멱등으로 보장한다. */
export function ensurePlaybookAndTeamSchema(db: Database.Database): void {
  db.exec(`${createPlaybookTablesSql()}\n${createPlaybookV2TablesSql()}\n${createTeamTablesSql()}`)
  for (const [table, column, definition] of ADDED_COLUMNS) {
    const exists = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((row) => row.name === column)
    if (!exists) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    }
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tasks_run_stage
      ON tasks(run_id, stage_id) WHERE stage_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_dispatch_retry_lineage
      ON dispatch_contexts(retry_of_dispatch_id) WHERE retry_of_dispatch_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_task_attempt
      ON dispatch_contexts(task_id, attempt_index) WHERE attempt_index IS NOT NULL;
  `)
}
