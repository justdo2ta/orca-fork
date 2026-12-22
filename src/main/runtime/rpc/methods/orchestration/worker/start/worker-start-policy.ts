import type { TuiAgent } from '../../../../../../../shared/agent-launch/catalog/tui-agent'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'
import type { OrchestrationDb } from '../../../../../orchestration/db/orchestration-db'
import type { TaskRow } from '../../../../../orchestration/db/orchestration-records'
import { OrchestrationError } from '../../../../../orchestration/orchestration-error'
import { assertRunPolicyAllowsWorker } from '../../../../../orchestration/run-policy-guidance'
import { fenceWorkerResources } from '../../../orchestration-worker-resource-fence'
import { followUpStageId } from '../../../../../orchestration/db/playbooks/task-stage-policy'
import { observeTerminalAgent } from '../../runs/terminal-agent-observation'

/** 연결된 서버로 보내는 시작은 정책 사본을 싣지 못한다. 조용히 우회하지 않고 거부한다. */
export function assertPolicyStartsHere(
  db: OrchestrationDb,
  runId: string | undefined,
  server: string | undefined
): void {
  if (!server || !runId || !db.getRunOrchestrationPolicySnapshot(runId)) {
    return
  }
  throw new OrchestrationError(
    'policy_remote_capability_required',
    `Run ${runId} is governed by a playbook, which a connected server cannot enforce. Start the worker without --on. No effects were applied.`,
    { effectsApplied: false }
  )
}

export async function fenceWorkerPolicyResources(
  runtime: OrcaRuntimeService,
  prepared: {
    policyRunId: string | undefined
    existingTask: Pick<TaskRow, 'stage_id'> | undefined
    followUp?: { of: string }
    params: { from: string }
  },
  signal?: AbortSignal
): Promise<void> {
  const { policyRunId } = prepared
  if (!policyRunId) {
    return
  }
  const db = runtime.getOrchestrationDb()
  const stageId =
    prepared.existingTask?.stage_id ?? followUpStageId(db, policyRunId, prepared.followUp?.of)
  await fenceWorkerResources(
    runtime,
    db,
    { id: policyRunId },
    { stage_id: stageId ?? null },
    prepared.params,
    db.getRunOrchestrationPolicySnapshot(policyRunId),
    signal
  )
}

/** 재사용 터미널은 요청에 에이전트가 없으므로 실제 실행 중인 에이전트로 정책을 판정한다. */
export function needsPolicyAgentObservation(
  db: OrchestrationDb,
  runId: string | undefined,
  agent: TuiAgent | undefined
): boolean {
  return Boolean(!agent && runId && db.getRunOrchestrationPolicySnapshot(runId))
}

export async function observePolicyAgent(
  runtime: OrcaRuntimeService,
  terminal: string
): Promise<TuiAgent | undefined> {
  return (await observeTerminalAgent(runtime, terminal).catch(() => null)) ?? undefined
}

/** Dispatch 삽입과 같은 동기 구간에서 호출해 정책 확인과 점유 사이에 틈을 두지 않는다. */
export function workerDispatchPolicy(
  db: OrchestrationDb,
  runId: string,
  agent: TuiAgent | undefined
) {
  const policySnapshot = db.getRunOrchestrationPolicySnapshot(runId)
  if (!policySnapshot) {
    return {}
  }
  assertRunPolicyAllowsWorker({ snapshot: policySnapshot, agent })
  return { policySnapshot, policyAgent: agent }
}
