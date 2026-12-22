import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { OrchestrationRunPolicySnapshot } from '../../../../../shared/orchestration-playbook-types'
import { OrchestrationError } from '../../orchestration-error'
import {
  assertRunPolicyParallelLimit,
  assertRunPolicyStageDispatch
} from '../../run-policy-guidance'
import type { OrchestrationDb } from '../orchestration-db'
import type { TaskRow } from '../orchestration-records'
import { recordDispatchAttempt, type DispatchHandoffReason } from './dispatch-attempt-record'

export type WorkerDispatchPolicyParams = {
  retryOf?: string
  handoffReason?: DispatchHandoffReason
  policySnapshot?: OrchestrationRunPolicySnapshot
  policyAgent?: TuiAgent
}

/** Dispatch를 만드는 트랜잭션 안에서 호출해야 병렬 제한 확인과 점유가 갈라지지 않는다. */
export function assertWorkerDispatchPolicy(
  db: OrchestrationDb,
  task: TaskRow,
  params: WorkerDispatchPolicyParams
): void {
  if (!params.retryOf && params.handoffReason) {
    throw new OrchestrationError(
      'invalid_argument',
      'A handoff reason requires retryOf Dispatch lineage.'
    )
  }
  assertRunPolicyParallelLimit({
    maxParallel: params.policySnapshot?.policy.workflow.maxParallel,
    activeDispatchIds: db.listActiveRunDispatchIds(task.run_id)
  })
  assertRunPolicyStageDispatch({
    snapshot: params.policySnapshot,
    stageId: task.stage_id,
    agent: params.policyAgent,
    activeStageIds: db.listActiveRunDispatchStageIds(task.run_id)
  })
}

export function recordWorkerDispatchAttempt(
  db: OrchestrationDb,
  dispatchId: string,
  task: TaskRow,
  params: WorkerDispatchPolicyParams
): void {
  recordDispatchAttempt(db, {
    dispatchId,
    taskId: task.id,
    handoffReason: params.retryOf ? (params.handoffReason ?? 'retry') : undefined
  })
}
