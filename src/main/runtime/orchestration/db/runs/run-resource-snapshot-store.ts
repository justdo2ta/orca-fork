import {
  OrchestrationRunResourceSnapshotInputSchema,
  OrchestrationRunResourceSnapshotSchema,
  type OrchestrationRunResourceSnapshot,
  type OrchestrationRunResourceSnapshotInput
} from '../../../../../shared/orchestration-run-resource-snapshot'
import type { StageResourceBinding } from '../../../../../shared/orchestration-playbook-types'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'

type RunResourceSnapshotRow = {
  run_id: string
  stage_id: string
  binding_id: string
  resource_id: string
  execution_host_id: string
  content_hash: string | null
  sanitized_summary_json: string
  availability: string
  checked_at: string
}

const SNAPSHOT_SAVEPOINT = 'snapshot_run_resources'

export function snapshotRunResources(
  this: OrchestrationDb,
  runId: string,
  inputs: readonly OrchestrationRunResourceSnapshotInput[]
): OrchestrationRunResourceSnapshot[] {
  const parsedInputs = inputs.map((input) => {
    const parsed = OrchestrationRunResourceSnapshotInputSchema.safeParse(input)
    if (!parsed.success) {
      throw new OrchestrationError(
        'resource_snapshot_invalid',
        'A Run resource snapshot is invalid.',
        parsed.error.issues
      )
    }
    return parsed.data
  })
  const bindings = runResourceBindings(this, runId)
  validateSnapshotBindings(bindings, parsedInputs)

  this.db.exec(`SAVEPOINT ${SNAPSHOT_SAVEPOINT}`)
  try {
    const existing = listRunResourceSnapshots.call(this, runId)
    if (existing.length > 0) {
      assertMatchingSnapshotSet(runId, existing, parsedInputs)
      this.db.exec(`RELEASE ${SNAPSHOT_SAVEPOINT}`)
      return existing
    }
    if (this.db.prepare('SELECT 1 FROM tasks WHERE run_id = ? LIMIT 1').get(runId)) {
      throw new OrchestrationError(
        'resource_snapshot_late',
        'Run resource snapshots must be captured before Tasks are created.'
      )
    }
    const insert = this.db.prepare(
      `INSERT INTO orchestration_run_resource_snapshots
         (run_id, stage_id, binding_id, resource_id, execution_host_id, content_hash,
          sanitized_summary_json, availability, checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const input of parsedInputs) {
      insert.run(
        runId,
        input.stageId,
        input.bindingId,
        input.resourceId,
        input.executionHostId,
        input.contentHash,
        JSON.stringify(input.sanitizedSummary),
        input.availability,
        input.checkedAt
      )
    }
    const stored = listRunResourceSnapshots.call(this, runId)
    this.db.exec(`RELEASE ${SNAPSHOT_SAVEPOINT}`)
    return stored
  } catch (error) {
    this.db.exec(`ROLLBACK TO ${SNAPSHOT_SAVEPOINT}`)
    this.db.exec(`RELEASE ${SNAPSHOT_SAVEPOINT}`)
    throw error
  }
}

export function listRunResourceSnapshots(
  this: OrchestrationDb,
  runId: string
): OrchestrationRunResourceSnapshot[] {
  const rows = this.db
    .prepare(
      `SELECT * FROM orchestration_run_resource_snapshots
       WHERE run_id = ?
       ORDER BY stage_id ASC, binding_id ASC`
    )
    .all(runId) as RunResourceSnapshotRow[]
  return rows.map(snapshotFromRow)
}

function runResourceBindings(
  db: OrchestrationDb,
  runId: string
): Map<string, StageResourceBinding> {
  const run = db.db.prepare('SELECT id FROM runs WHERE id = ?').get(runId)
  if (!run) {
    throw new OrchestrationError('run_not_found', `Run not found: ${runId}`)
  }
  const snapshot = db.getRunOrchestrationPolicySnapshot(runId)
  if (!snapshot || snapshot.policy.schemaVersion !== 2) {
    throw new OrchestrationError(
      'resource_snapshot_policy_required',
      'Run resource snapshots require a readable v2 policy snapshot.'
    )
  }
  return new Map(
    snapshot.policy.workflow.stages.flatMap((stage) =>
      stage.resourceBindings.map((binding) => [`${stage.id}\0${binding.id}`, binding] as const)
    )
  )
}

function validateSnapshotBindings(
  bindings: Map<string, StageResourceBinding>,
  inputs: readonly OrchestrationRunResourceSnapshotInput[]
): void {
  const inputKeys = new Set<string>()
  for (const input of inputs) {
    const key = `${input.stageId}\0${input.bindingId}`
    const binding = bindings.get(key)
    if (!binding || inputKeys.has(key)) {
      throw bindingMismatch(input.stageId, input.bindingId)
    }
    inputKeys.add(key)
    if (input.sanitizedSummary.kind !== binding.kind) {
      throw new OrchestrationError(
        'resource_snapshot_kind_mismatch',
        `Resource snapshot kind does not match binding ${input.bindingId}.`,
        { stageId: input.stageId, bindingId: input.bindingId }
      )
    }
  }
  if (inputKeys.size !== bindings.size) {
    const missing = Array.from(bindings.keys()).find((key) => !inputKeys.has(key))!
    const [stageId, bindingId] = missing.split('\0')
    throw bindingMismatch(stageId!, bindingId!)
  }
}

function bindingMismatch(stageId: string, bindingId: string): OrchestrationError {
  return new OrchestrationError(
    'resource_snapshot_binding_mismatch',
    'Run resource snapshots must resolve every policy binding exactly once.',
    { stageId, bindingId }
  )
}

function assertMatchingSnapshotSet(
  runId: string,
  existing: readonly OrchestrationRunResourceSnapshot[],
  inputs: readonly OrchestrationRunResourceSnapshotInput[]
): void {
  const existingByBinding = new Map(
    existing.map(({ runId: _runId, ...snapshot }) => [
      `${snapshot.stageId}\0${snapshot.bindingId}`,
      snapshot
    ])
  )
  const matches =
    existingByBinding.size === inputs.length &&
    inputs.every((input) => {
      const stored = existingByBinding.get(`${input.stageId}\0${input.bindingId}`)
      return stored !== undefined && JSON.stringify(stored) === JSON.stringify(input)
    })
  if (matches) {
    return
  }
  throw new OrchestrationError(
    'resource_snapshot_conflict',
    `Run ${runId} already has a different immutable resource snapshot.`
  )
}

function snapshotFromRow(row: RunResourceSnapshotRow): OrchestrationRunResourceSnapshot {
  try {
    return OrchestrationRunResourceSnapshotSchema.parse({
      runId: row.run_id,
      stageId: row.stage_id,
      bindingId: row.binding_id,
      resourceId: row.resource_id,
      executionHostId: row.execution_host_id,
      contentHash: row.content_hash,
      sanitizedSummary: JSON.parse(row.sanitized_summary_json),
      availability: row.availability,
      checkedAt: row.checked_at
    })
  } catch {
    throw new OrchestrationError(
      'resource_snapshot_unreadable',
      'A stored Run resource snapshot is unreadable.',
      { runId: row.run_id, stageId: row.stage_id, bindingId: row.binding_id }
    )
  }
}

export type RunResourceSnapshotStoreMethods = {
  snapshotRunResources: typeof snapshotRunResources
  listRunResourceSnapshots: typeof listRunResourceSnapshots
}

export function attachRunResourceSnapshotStore(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, { snapshotRunResources, listRunResourceSnapshots })
}
