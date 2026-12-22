import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../../../shared/orchestration-playbook-samples'
import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'

export function savePlaybook(db: OrchestrationDb, maxParallel?: number) {
  const policy = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  if (maxParallel !== undefined) {
    policy.workflow.maxParallel = maxParallel
  }
  return db.saveOrchestrationPlaybook({ name: 'Enforced', policy })
}

export function bindPlaybook(db: OrchestrationDb, runId: string, maxParallel?: number): void {
  db.snapshotRunOrchestrationPolicy({
    runId,
    explicitPlaybookId: savePlaybook(db, maxParallel).id
  })
}
