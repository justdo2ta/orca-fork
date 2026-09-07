import type { RunRow } from '../../types'
import type { OrchestrationRunResourceSnapshotInput } from '../../../../../shared/orchestration-run-resource-snapshot'
import { OrchestrationError } from '../../orchestration-error'
import type { ExpectedRunPolicyResolution } from '../playbooks/run-policy-snapshot-store'
import { generateId } from '../generated-id'
import type { OrchestrationDb } from '../orchestration-db'

// ── Runs ──

export function createRun(
  this: OrchestrationDb,
  params: {
    objective: string
    coordinatorHandle: string
    coordinatorPaneKey: string
    projectId?: string
    explicitPlaybookId?: string
    expectedPlaybookRevision?: number
    resourceSnapshots?: readonly OrchestrationRunResourceSnapshotInput[]
    expectedPolicyResolution?: ExpectedRunPolicyResolution
  }
): RunRow {
  const id = generateId('run')
  this.db.exec('BEGIN IMMEDIATE')
  try {
    this.unbindOtherRunsForPane(params.coordinatorPaneKey)
    this.db
      .prepare(
        `INSERT INTO runs (
           id, objective, coordinator_handle, coordinator_pane_key,
           consumer_generation, legacy
         ) VALUES (?, ?, ?, ?, 1, 0)`
      )
      .run(id, params.objective, params.coordinatorHandle, params.coordinatorPaneKey)
    this.rememberRunCoordinatorHandle(id, params.coordinatorHandle)
    const policySnapshot = this.snapshotRunOrchestrationPolicy({
      runId: id,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      ...(params.explicitPlaybookId ? { explicitPlaybookId: params.explicitPlaybookId } : {}),
      ...(params.expectedPlaybookRevision === undefined
        ? {}
        : { expectedRevision: params.expectedPlaybookRevision }),
      ...(params.expectedPolicyResolution
        ? { expectedResolution: params.expectedPolicyResolution }
        : {})
    })
    const hasResourceBindings =
      policySnapshot?.policy.schemaVersion === 2 &&
      policySnapshot.policy.workflow.stages.some((stage) => stage.resourceBindings.length > 0)
    if (hasResourceBindings && params.resourceSnapshots === undefined) {
      throw new OrchestrationError(
        'resource_snapshot_required',
        'A v2 Run with resource bindings requires preflight resource snapshots.'
      )
    }
    if (params.resourceSnapshots !== undefined) {
      this.snapshotRunResources(id, params.resourceSnapshots)
    }
    this.db.exec('COMMIT')
  } catch (error) {
    this.db.exec('ROLLBACK')
    throw error
  }
  return this.getRun(id) as RunRow
}

export type RunCreateMethods = {
  createRun: typeof createRun
}

export function attachRunCreate(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, {
    createRun
  })
}
