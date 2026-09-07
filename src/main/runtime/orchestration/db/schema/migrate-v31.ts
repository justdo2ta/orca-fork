import type { OrchestrationDb } from '../orchestration-db'
import { createPlaybookV2TablesSql } from './create-playbook-v2-tables-sql'

export function applySchemaMigrationV31(this: OrchestrationDb, current: number): void {
  if (current >= 31) {
    return
  }
  this.db.exec(createPlaybookV2TablesSql())
  if (!this.hasColumn('orchestration_run_policy_snapshots', 'policy_schema_version')) {
    this.db.exec(
      'ALTER TABLE orchestration_run_policy_snapshots ADD COLUMN policy_schema_version INTEGER NOT NULL DEFAULT 1'
    )
  }
  if (!this.hasColumn('orchestration_run_policy_snapshots', 'source_v1_playbook_id')) {
    this.db.exec(
      'ALTER TABLE orchestration_run_policy_snapshots ADD COLUMN source_v1_playbook_id TEXT'
    )
  }
  if (!this.hasColumn('orchestration_run_policy_snapshots', 'source_v1_playbook_revision')) {
    this.db.exec(
      'ALTER TABLE orchestration_run_policy_snapshots ADD COLUMN source_v1_playbook_revision INTEGER'
    )
  }
  if (!this.hasColumn('tasks', 'stage_id')) {
    this.db.exec('ALTER TABLE tasks ADD COLUMN stage_id TEXT')
  }
  if (!this.hasColumn('dispatch_contexts', 'retry_of_dispatch_id')) {
    this.db.exec('ALTER TABLE dispatch_contexts ADD COLUMN retry_of_dispatch_id TEXT')
  }
  if (!this.hasColumn('dispatch_contexts', 'attempt_index')) {
    this.db.exec('ALTER TABLE dispatch_contexts ADD COLUMN attempt_index INTEGER')
  }
  if (!this.hasColumn('dispatch_contexts', 'handoff_reason')) {
    this.db.exec('ALTER TABLE dispatch_contexts ADD COLUMN handoff_reason TEXT')
  }
  this.db.exec(`
    CREATE INDEX IF NOT EXISTS idx_tasks_run_stage
      ON tasks(run_id, stage_id) WHERE stage_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_dispatch_retry_lineage
      ON dispatch_contexts(retry_of_dispatch_id) WHERE retry_of_dispatch_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_task_attempt
      ON dispatch_contexts(task_id, attempt_index) WHERE attempt_index IS NOT NULL;
  `)
}
