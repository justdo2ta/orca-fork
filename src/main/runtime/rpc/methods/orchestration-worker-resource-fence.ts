import type { OrchestrationRunPolicySnapshot } from '../../../../shared/orchestration-playbook-types'
import { diagnoseRunResourceChanges } from '../../../../shared/orchestration-run-resource-diagnostics'
import { OrchestrationRunResourceObservationSchema } from '../../../../shared/orchestration-run-resource-snapshot'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import type { RunRow, TaskRow } from '../../orchestration/db/orchestration-records'
import { inspectRunResources } from './orchestration-run-resource-preparation'

export async function fenceWorkerResources(
  runtime: OrcaRuntimeService,
  db: OrchestrationDb,
  run: Pick<RunRow, 'id'>,
  task: Pick<TaskRow, 'stage_id'>,
  request: { from: string },
  policySnapshot: OrchestrationRunPolicySnapshot | undefined,
  signal?: AbortSignal
): Promise<void> {
  if (!policySnapshot || policySnapshot.policy.schemaVersion !== 2) {
    return
  }
  const snapshots = db.listRunResourceSnapshots(run.id)
  if (snapshots.length === 0) {
    return
  }
  if (!task.stage_id) {
    throw new OrchestrationError(
      'resource_dispatch_stage_required',
      'A Task stage is required before dispatching a resource-bound Run.'
    )
  }
  const stageSnapshots = snapshots.filter((snapshot) => snapshot.stageId === task.stage_id)
  if (stageSnapshots.length === 0) {
    return
  }
  const executionHostIds = new Set(snapshots.map((snapshot) => snapshot.executionHostId))
  if (executionHostIds.size !== 1) {
    throw new OrchestrationError(
      'resource_dispatch_host_mismatch',
      'Run resource snapshots do not share one execution host.'
    )
  }
  const expectedExecutionHostId = executionHostIds.values().next().value!
  const preflight = await inspectRunResources(
    runtime,
    { policy: policySnapshot.policy, scope: policySnapshot.scope },
    {
      from: request.from,
      ...(policySnapshot.scope.kind === 'project'
        ? { projectId: policySnapshot.scope.projectId }
        : {}),
      expectedExecutionHostId
    },
    signal
  )
  if (!preflight) {
    throw new OrchestrationError(
      'resource_dispatch_unverifiable',
      'The execution host did not return resource observations.'
    )
  }
  const observations = preflight.snapshots
    .filter((snapshot) => snapshot.stageId === task.stage_id)
    .map((snapshot) =>
      OrchestrationRunResourceObservationSchema.parse({
        stageId: snapshot.stageId,
        bindingId: snapshot.bindingId,
        resourceId: snapshot.resourceId,
        executionHostId: snapshot.executionHostId,
        contentHash: snapshot.contentHash,
        availability: snapshot.availability,
        checkedAt: snapshot.checkedAt
      })
    )
  const diagnostics = diagnoseRunResourceChanges({
    policy: policySnapshot.policy,
    snapshots: stageSnapshots,
    observations
  })
  const hasBlocker = diagnostics.some((diagnostic) => diagnostic.severity === 'blocker')
  const requiresDecision = diagnostics.some((diagnostic) =>
    diagnostic.remediation.some((remediation) => remediation.kind === 'open-decision-gate')
  )
  if (hasBlocker || requiresDecision) {
    throw new OrchestrationError(
      hasBlocker ? 'resource_dispatch_blocked' : 'resource_dispatch_decision_required',
      hasBlocker
        ? 'Run resources changed after preflight. No worker was started.'
        : 'Run resources require a decision before dispatch. No worker was started.',
      { diagnostics }
    )
  }
}
