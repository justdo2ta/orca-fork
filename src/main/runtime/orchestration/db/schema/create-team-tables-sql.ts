export function createTeamTablesSql(): string {
  return `
    CREATE TABLE IF NOT EXISTS orchestration_teams_v3 (
      id TEXT PRIMARY KEY,
      revision INTEGER NOT NULL CHECK(revision >= 1),
      definition_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orchestration_team_runs_v3 (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      worktree_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      request_key TEXT NOT NULL UNIQUE,
      run_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_team_runs_v3_session
      ON orchestration_team_runs_v3(worktree_id, session_id, created_at DESC);
  `
}
