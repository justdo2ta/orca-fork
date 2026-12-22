import { OrchestrationError } from '../../../../../../orchestration/orchestration-error'
import type { WorkerStartInput } from '../worker-start-input'
import type { OrchestrationEntryCaller } from '../../../../../../orchestration/addressing/orchestration-caller-identity'

/** Fields only a paired Orca coordinating the Run may send. */
export function assertPeerOnlyStartFields(
  orchestrationCaller: OrchestrationEntryCaller | undefined,
  params: WorkerStartInput,
  placement: string
): void {
  if (params.adoptTaskId !== undefined && orchestrationCaller?.kind !== 'peer') {
    throw new OrchestrationError(
      'invalid_argument',
      'Only the paired Orca coordinating a Run names its Task IDs. No effects were applied.',
      { effectsApplied: false }
    )
  }
  if (
    params.crossStoreParent &&
    (orchestrationCaller?.kind !== 'peer' || placement !== 'new-child')
  ) {
    throw new OrchestrationError(
      'invalid_argument',
      "Only the paired Orca coordinating a Run names its own workspace as a new-child's parent. No effects were applied.",
      { effectsApplied: false }
    )
  }
  if (params.botOwner && orchestrationCaller?.kind !== 'peer') {
    throw new OrchestrationError(
      'invalid_argument',
      'Only the paired Orca coordinating a Run stamps its agent owner on a worker workspace. No effects were applied.',
      { effectsApplied: false }
    )
  }
}
