import type Database from '../sqlite/sync-database'
import {
  AgentTeamDraftSchema,
  type AgentTeam,
  type AgentTeamDraft,
  type TeamContext,
  type TeamRun
} from '../../shared/agent-team-types'
import { OrchestrationError } from '../runtime/orchestration/orchestration-error'

type TeamRow = {
  id: string
  revision: number
  definition_json: string
  created_at: string
  updated_at: string
}
type RunRow = { run_json: string }
type ExistsRow = { found: number }

export class TeamRepository {
  constructor(private readonly db: Database.Database) {}

  listTeams(): AgentTeam[] {
    const rows = this.db
      .prepare('SELECT * FROM orchestration_teams_v3 ORDER BY updated_at DESC')
      .all() as unknown as TeamRow[]
    return rows.map((row) => this.readTeam(row))
  }

  getTeam(id: string): AgentTeam | undefined {
    const row = this.db.prepare('SELECT * FROM orchestration_teams_v3 WHERE id = ?').get(id) as
      | TeamRow
      | undefined
    return row ? this.readTeam(row) : undefined
  }

  saveTeam(id: string, expectedRevision: number, draft: AgentTeamDraft): AgentTeam {
    const now = new Date().toISOString()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const current = this.getTeam(id)
      if ((current?.revision ?? 0) !== expectedRevision) {
        throw new OrchestrationError(
          'team_revision_conflict',
          '팀 설정이 변경되었습니다. 새로고침 후 다시 저장하세요.'
        )
      }
      const revision = expectedRevision + 1
      this.db
        .prepare(`INSERT INTO orchestration_teams_v3
        (id, revision, definition_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET revision = excluded.revision,
          definition_json = excluded.definition_json, updated_at = excluded.updated_at`)
        .run(id, revision, JSON.stringify(draft), current?.createdAt ?? now, now)
      this.db.exec('COMMIT')
      return { ...draft, id, revision, createdAt: current?.createdAt ?? now, updatedAt: now }
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  deleteTeam(id: string, expectedRevision: number): boolean {
    const result = this.db
      .prepare('DELETE FROM orchestration_teams_v3 WHERE id = ? AND revision = ?')
      .run(id, expectedRevision)
    if (!result.changes && this.getTeam(id)) {
      throw new OrchestrationError(
        'team_revision_conflict',
        '팀 설정이 변경되었습니다. 새로고침 후 다시 삭제하세요.'
      )
    }
    return result.changes > 0
  }

  getRun(id: string): TeamRun | undefined {
    const row = this.db
      .prepare('SELECT run_json FROM orchestration_team_runs_v3 WHERE id = ?')
      .get(id) as RunRow | undefined
    return row ? this.readRun(row) : undefined
  }

  findRunByRequestKey(requestKey: string): TeamRun | undefined {
    const row = this.db
      .prepare('SELECT run_json FROM orchestration_team_runs_v3 WHERE request_key = ?')
      .get(requestKey) as RunRow | undefined
    return row ? this.readRun(row) : undefined
  }

  hasExecutionOrigin(worktreeId: string, paneKey: string, terminalHandle: string): boolean {
    const row = this.db
      .prepare(`SELECT 1 AS found
        FROM orchestration_team_runs_v3 AS run
        JOIN json_each(run.run_json, '$.executions') AS execution
        WHERE run.worktree_id = ?
          AND (
            json_extract(execution.value, '$.executionPaneKey') = ?
            OR json_extract(execution.value, '$.terminalHandle') = ?
          )
        LIMIT 1`)
      .get(worktreeId, paneKey, terminalHandle) as ExistsRow | undefined
    return row?.found === 1
  }

  listRuns(context?: TeamContext): TeamRun[] {
    const rows = context
      ? this.db
          .prepare(
            'SELECT run_json FROM orchestration_team_runs_v3 WHERE worktree_id = ? AND session_id = ? ORDER BY created_at DESC LIMIT 50'
          )
          .all(context.worktreeId, context.sessionId)
      : this.db
          .prepare(
            'SELECT run_json FROM orchestration_team_runs_v3 ORDER BY created_at DESC LIMIT 100'
          )
          .all()
    return (rows as unknown as RunRow[]).map((row) => this.readRun(row))
  }

  saveRun(run: TeamRun): void {
    this.db
      .prepare(`INSERT INTO orchestration_team_runs_v3
      (id, team_id, worktree_id, session_id, request_key, run_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET run_json = excluded.run_json, updated_at = excluded.updated_at`)
      .run(
        run.id,
        run.team.id,
        run.context.worktreeId,
        run.context.sessionId,
        run.requestKey,
        JSON.stringify(run),
        run.createdAt,
        run.updatedAt
      )
  }

  private readTeam(row: TeamRow): AgentTeam {
    return {
      ...AgentTeamDraftSchema.parse(JSON.parse(row.definition_json)),
      id: row.id,
      revision: row.revision,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  }

  private readRun(row: RunRow): TeamRun {
    const run = JSON.parse(row.run_json) as TeamRun
    AgentTeamDraftSchema.parse(run.team)
    return run
  }
}
