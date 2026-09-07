export function createPlaybookV2TablesSql(): string {
  return `
CREATE TABLE IF NOT EXISTS orchestration_playbooks_v2 (
  id                          TEXT PRIMARY KEY,
  name                        TEXT NOT NULL,
  description                 TEXT NOT NULL DEFAULT '',
  revision                    INTEGER NOT NULL CHECK(revision >= 1),
  source_template_id          TEXT,
  source_v1_playbook_id       TEXT,
  source_v1_playbook_revision INTEGER,
  policy_json                 TEXT NOT NULL,
  created_at                  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at                  TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK(
    (source_v1_playbook_id IS NULL AND source_v1_playbook_revision IS NULL) OR
    (source_v1_playbook_id IS NOT NULL AND source_v1_playbook_revision >= 1)
  )
);

CREATE TABLE IF NOT EXISTS orchestration_playbook_assignments_v2 (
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

CREATE INDEX IF NOT EXISTS idx_orchestration_assignments_v2_playbook
  ON orchestration_playbook_assignments_v2(playbook_id);

CREATE TABLE IF NOT EXISTS orchestration_run_resource_snapshots (
  run_id                 TEXT NOT NULL,
  stage_id               TEXT NOT NULL,
  binding_id             TEXT NOT NULL,
  resource_id            TEXT NOT NULL,
  execution_host_id      TEXT NOT NULL,
  content_hash           TEXT,
  sanitized_summary_json TEXT NOT NULL,
  availability           TEXT NOT NULL
    CHECK(availability IN ('available', 'missing', 'unverifiable', 'invalid')),
  checked_at             TEXT NOT NULL,
  PRIMARY KEY(run_id, stage_id, binding_id)
);

CREATE INDEX IF NOT EXISTS idx_orchestration_run_resources_resource
  ON orchestration_run_resource_snapshots(resource_id);
`
}
