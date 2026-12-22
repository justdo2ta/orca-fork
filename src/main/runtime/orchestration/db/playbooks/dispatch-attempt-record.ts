import type { OrchestrationDb } from '../orchestration-db'

export type DispatchHandoffReason = 'retry' | 'codex-handoff' | 'manual'

/** Dispatch 삽입과 같은 트랜잭션에서 Task별 시도 순번과 인계 사유를 남긴다. */
export function recordDispatchAttempt(
  db: OrchestrationDb,
  params: { dispatchId: string; taskId: string; handoffReason?: DispatchHandoffReason }
): void {
  const { attempt_index: attemptIndex } = db.db
    .prepare(
      'SELECT COALESCE(MAX(attempt_index), 0) + 1 AS attempt_index FROM dispatch_contexts WHERE task_id = ?'
    )
    .get(params.taskId) as { attempt_index: number }
  const handoffReason = params.handoffReason ?? (attemptIndex > 1 ? 'manual' : null)
  db.db
    .prepare('UPDATE dispatch_contexts SET attempt_index = ?, handoff_reason = ? WHERE id = ?')
    .run(attemptIndex, handoffReason, params.dispatchId)
}
