# Saved Playbooks

Saved orchestration playbooks make Codex the coordinator and define the allowed Claude/Grok worker roles, workflow stages, concurrency, ownership guidance, review gates, and fallback guidance. A selected playbook outranks repository rules and agent defaults when they conflict; platform security, permissions, sandbox restrictions, and runtime safety fences still outrank it.

Resolution happens once when a Run is created and is stored as an immutable snapshot:

1. `--playbook <saved_id>` selects that exact revision explicitly.
2. Otherwise an automatic Project assignment for `--project-id <id>` wins.
3. Otherwise the automatic Global assignment applies.
4. Otherwise the Run has no playbook snapshot.

`manual` playbooks never bind through Project or Global assignment; select them with `--playbook`. `adaptive` and `always` playbooks are eligible for automatic resolution. `--playbook-revision` is an optimistic concurrency guard and is invalid without `--playbook`.

```bash
ORCA orchestration run-create --objective "<objective>" --project-id <project_id> --json
ORCA orchestration run-create --objective "<objective>" --project-id <project_id> --playbook <saved_id> --playbook-revision <n> --json
ORCA orchestration run-current --json
ORCA orchestration run-show --id <run_id> --json
```

The Run creation, current, and show responses include `policySnapshot`, its source (`explicit`, `project`, or `global`), scope, revision, and integrity hash. A pre-existing Run with `policySnapshot: null` remains unenforced; create a new Run to adopt a newly activated playbook. A corrupt assigned policy fails closed instead of falling back silently. Read-only Run inspection reports an unreadable or future-schema snapshot under `policyUnreadable`, while worker start and actual dispatch still fail closed with `policy_unreadable`.

Policy-bound Run creation verifies that Orca identifies the coordinator terminal as the configured Codex agent. If it returns `policy_coordinator_identity_required`, run the command from a live Codex terminal; do not impersonate a coordinator with `--from`.

Policy-bound work must use `worker-start --agent claude|grok`, or reuse an existing terminal whose actual agent identity Orca can verify. If reuse returns `policy_worker_identity_required`, remove `--terminal` and launch a fresh worker with an allowed `--agent`. Actual low-level `dispatch` is rejected for policy-bound Runs; `dispatch --dry-run` remains available to inspect the generated preamble. Connected-server workers currently return `policy_remote_capability_required` for policy-bound Runs because remote policy enforcement is not yet supported.

Current hard enforcement covers the coordinator identity, worker allowlist, verified reused-terminal identity, immutable snapshot integrity, and `maxParallel`. `playbook_not_found` means the saved ID no longer exists or was mistyped; reload the catalog and select a current ID. `playbook_revision_conflict` means the playbook changed; reload before retrying. `policy_worker_not_allowed` means the selected worker is absent from the saved allowlist; `policy_parallel_limit` returns the blocking Dispatch IDs to wait for or settle. A v2 Run also requires `task-create --stage <stage_id>` and enforces that stage's agent, declared write access, and exact-file concurrent writer claims at Dispatch creation. Glob or directory overlap remains advisory, and path claims are scheduler ownership declarations rather than a filesystem sandbox. V1 stage ordering, access, path rules, gates, and fallback remain guidance.
