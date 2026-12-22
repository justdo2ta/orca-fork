import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'

/** 후속 작업은 이어받는 Task와 같은 단계다. 다른 Run의 단계는 이 Run의 정책에 없다. */
export function followUpStageId(
  db: OrchestrationDb,
  runId: string | undefined,
  followUpOf: string | undefined
): string | undefined {
  const earlier = followUpOf ? db.getDispatchContextById(followUpOf) : undefined
  const task = earlier && earlier.run_id === runId ? db.getTask(earlier.task_id) : undefined
  return task?.stage_id ?? undefined
}

/** v2 플레이북 Run은 정책에 있는 단계만 Task로 만들 수 있다. */
export function resolveTaskStageId(
  db: OrchestrationDb,
  runId: string,
  requestedStageId: string | undefined
): string | null {
  const policySnapshot = db.getRunOrchestrationPolicySnapshot(runId)
  const stageId = requestedStageId?.trim() || undefined
  if (policySnapshot?.policy.schemaVersion !== 2) {
    if (stageId) {
      throw new OrchestrationError(
        'policy_stage_not_found',
        `Run ${runId} does not have a v2 policy snapshot with stage ${stageId}.`
      )
    }
    return null
  }
  if (!stageId) {
    throw new OrchestrationError(
      'policy_stage_required',
      `Run ${runId} uses a v2 playbook; Task creation requires a stage ID.`
    )
  }
  if (!policySnapshot.policy.workflow.stages.some((stage) => stage.id === stageId)) {
    throw new OrchestrationError(
      'policy_stage_not_found',
      `Stage ${stageId} is not present in the Run policy snapshot.`
    )
  }
  return stageId
}
