export function createPlaybookTablesSql(): string {
  return `
CREATE TABLE IF NOT EXISTS orchestration_playbooks (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  revision            INTEGER NOT NULL CHECK(revision >= 1),
  source_template_id  TEXT,
  policy_json         TEXT NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orchestration_playbook_assignments (
  scope_key          TEXT PRIMARY KEY,
  scope_kind         TEXT NOT NULL CHECK(scope_kind IN ('global', 'project')),
  project_id         TEXT,
  playbook_id        TEXT NOT NULL,
  playbook_revision  INTEGER NOT NULL CHECK(playbook_revision >= 1),
  activated_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(
    (scope_kind = 'global' AND scope_key = 'global' AND project_id IS NULL) OR
    (scope_kind = 'project' AND project_id IS NOT NULL AND scope_key = 'project:' || project_id)
  )
);

CREATE INDEX IF NOT EXISTS idx_orchestration_assignments_playbook
  ON orchestration_playbook_assignments(playbook_id);

CREATE TABLE IF NOT EXISTS orchestration_run_policy_snapshots (
  run_id               TEXT PRIMARY KEY,
  playbook_id          TEXT NOT NULL,
  playbook_revision    INTEGER NOT NULL CHECK(playbook_revision >= 1),
  playbook_name        TEXT NOT NULL,
  resolution_source    TEXT NOT NULL CHECK(resolution_source IN ('explicit', 'project', 'global')),
  scope_kind           TEXT NOT NULL CHECK(scope_kind IN ('global', 'project')),
  project_id           TEXT,
  policy_hash          TEXT NOT NULL,
  policy_json          TEXT NOT NULL,
  policy_schema_version INTEGER NOT NULL DEFAULT 1 CHECK(policy_schema_version IN (1, 2)),
  source_v1_playbook_id TEXT,
  source_v1_playbook_revision INTEGER,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(
    (scope_kind = 'global' AND project_id IS NULL) OR
    (scope_kind = 'project' AND project_id IS NOT NULL)
  ),
  CHECK(
    (source_v1_playbook_id IS NULL AND source_v1_playbook_revision IS NULL) OR
    (source_v1_playbook_id IS NOT NULL AND source_v1_playbook_revision >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_orchestration_run_policy_playbook
  ON orchestration_run_policy_snapshots(playbook_id, playbook_revision);
`
}
