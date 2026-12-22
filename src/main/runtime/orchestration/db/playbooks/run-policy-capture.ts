import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import type { RunPolicyParams } from '../runs/run-create'

/** Run 생성 트랜잭션 안에서 활성 플레이북과 리소스 상태를 고정한다. */
export function captureRunPolicy(
  db: OrchestrationDb,
  runId: string,
  params: RunPolicyParams
): void {
  const policySnapshot = db.snapshotRunOrchestrationPolicy({
    runId,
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
    db.snapshotRunResources(runId, params.resourceSnapshots)
  }
}
