import { createHash } from 'node:crypto'
import type {
  OrchestrationRunPolicySnapshot,
  OrchestrationRunPolicySnapshotInspection
} from '../../../../../shared/orchestration-playbook-types'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import { snapshotFromRow, type RunPolicySnapshotRow } from './playbook-records'

export type ExpectedRunPolicyResolution = {
  playbookId: string
  playbookRevision: number
  source: 'explicit' | 'project' | 'global'
  scope: { kind: 'global' } | { kind: 'project'; projectId: string }
}

export function snapshotRunOrchestrationPolicy(
  this: OrchestrationDb,
  params: {
    runId: string
    projectId?: string
    explicitPlaybookId?: string
    expectedRevision?: number
    expectedResolution?: ExpectedRunPolicyResolution
  }
): OrchestrationRunPolicySnapshot | undefined {
  const effective = this.resolveEffectiveOrchestrationPlaybookAny(params)
  if (
    params.expectedResolution &&
    !matchesExpectedResolution(effective, params.expectedResolution)
  ) {
    throw new OrchestrationError(
      'resource_preflight_stale',
      'The effective playbook changed after resource preflight. Run preflight again.'
    )
  }
  if (!effective) {
    return undefined
  }
  const policyJson = JSON.stringify(effective.playbook.policy)
  const policyHash = createHash('sha256').update(policyJson).digest('hex')
  const projectId = effective.scope.kind === 'project' ? effective.scope.projectId : null
  const sourceV1 = 'sourceV1' in effective.playbook ? effective.playbook.sourceV1 : null
  this.db
    .prepare(
      `INSERT INTO orchestration_run_policy_snapshots
         (run_id, playbook_id, playbook_revision, playbook_name, resolution_source,
          scope_kind, project_id, policy_hash, policy_json, policy_schema_version,
          source_v1_playbook_id, source_v1_playbook_revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(run_id) DO NOTHING`
    )
    .run(
      params.runId,
      effective.playbook.id,
      effective.playbook.revision,
      effective.playbook.name,
      effective.source,
      effective.scope.kind,
      projectId,
      policyHash,
      policyJson,
      effective.playbook.policy.schemaVersion,
      sourceV1?.playbookId ?? null,
      sourceV1?.playbookRevision ?? null
    )
  return this.getRunOrchestrationPolicySnapshot(params.runId)
}

function matchesExpectedResolution(
  effective: ReturnType<OrchestrationDb['resolveEffectiveOrchestrationPlaybookAny']>,
  expected: ExpectedRunPolicyResolution
): boolean {
  if (
    !effective ||
    effective.playbook.id !== expected.playbookId ||
    effective.playbook.revision !== expected.playbookRevision ||
    effective.source !== expected.source ||
    effective.scope.kind !== expected.scope.kind
  ) {
    return false
  }
  return (
    effective.scope.kind === 'global' ||
    (expected.scope.kind === 'project' && effective.scope.projectId === expected.scope.projectId)
  )
}

export function getRunOrchestrationPolicySnapshot(
  this: OrchestrationDb,
  runId: string
): OrchestrationRunPolicySnapshot | undefined {
  const inspection = this.inspectRunOrchestrationPolicySnapshot(runId)
  if (inspection.unreadable) {
    throw new OrchestrationError(
      inspection.unreadable.errorCode,
      inspection.unreadable.error,
      inspection.unreadable
    )
  }
  return inspection.snapshot ?? undefined
}

export function inspectRunOrchestrationPolicySnapshot(
  this: OrchestrationDb,
  runId: string
): OrchestrationRunPolicySnapshotInspection {
  const row = this.db
    .prepare('SELECT * FROM orchestration_run_policy_snapshots WHERE run_id = ?')
    .get(runId) as RunPolicySnapshotRow | undefined
  if (!row) {
    return { snapshot: null, unreadable: null }
  }
  try {
    return { snapshot: snapshotFromRow(row), unreadable: null }
  } catch (error) {
    return {
      snapshot: null,
      unreadable: {
        runId: row.run_id,
        playbookId: row.playbook_id,
        playbookRevision: row.playbook_revision,
        playbookName: row.playbook_name,
        errorCode: 'policy_unreadable',
        error: error instanceof Error ? error.message : 'The Run policy snapshot is unreadable.'
      }
    }
  }
}

export type OrchestrationRunPolicySnapshotStoreMethods = {
  snapshotRunOrchestrationPolicy: typeof snapshotRunOrchestrationPolicy
  getRunOrchestrationPolicySnapshot: typeof getRunOrchestrationPolicySnapshot
  inspectRunOrchestrationPolicySnapshot: typeof inspectRunOrchestrationPolicySnapshot
}

export function attachOrchestrationRunPolicySnapshotStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    snapshotRunOrchestrationPolicy,
    getRunOrchestrationPolicySnapshot,
    inspectRunOrchestrationPolicySnapshot
  })
}
