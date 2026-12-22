import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import { SCHEMA_VERSION } from '../contract-constants'
import { OrchestrationDb } from '../orchestration-db'

const dirs: string[] = []

function forkV31Path(): string {
  const dir = mkdtempSync(join(tmpdir(), 'fork-v31-'))
  dirs.push(dir)
  const path = join(dir, 'orchestration.db')
  const db = new Database(path)
  db.exec(readFileSync(join(__dirname, 'fork-v31-schema.fixture.sql'), 'utf8'))
  db.exec(`
    INSERT INTO runs (id, objective, home_database, consumer_generation, legacy)
      VALUES ('run_legacy_local', 'legacy', 'this_database', 0, 1), ('run_a', 'goal', 'this_database', 1, 0);
    INSERT INTO tasks (id, run_id, stage_id, spec) VALUES ('task_a', 'run_a', 'verify', 'spec');
    INSERT INTO dispatch_contexts (id, run_id, task_id, attempt_index, handoff_reason, status)
      VALUES ('ctx_a', 'run_a', 'task_a', 2, 'retry', 'completed');
    INSERT INTO orchestration_teams_v3 VALUES ('team_a', 3, '{"name":"QA"}', '2026', '2026');
    PRAGMA user_version = 31;
  `)
  db.close()
  return path
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('fork v31 database upgrade', () => {
  it('applies the upstream v30+ steps the fork stamp skipped and keeps fork data', () => {
    const path = forkV31Path()
    for (let open = 0; open < 2; open += 1) {
      const orchestration = new OrchestrationDb(path)
      const { db } = orchestration
      expect(db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION)
      expect(
        db.prepare('SELECT depth, attempt_index, handoff_reason FROM dispatch_contexts').all()
      ).toEqual([{ depth: 1, attempt_index: 2, handoff_reason: 'retry' }])
      expect(db.prepare("SELECT stage_id FROM tasks WHERE id = 'task_a'").all()).toEqual([
        { stage_id: 'verify' }
      ])
      expect(db.prepare('SELECT id, revision FROM orchestration_teams_v3').all()).toEqual([
        { id: 'team_a', revision: 3 }
      ])
      orchestration.close()
    }
  })
})
