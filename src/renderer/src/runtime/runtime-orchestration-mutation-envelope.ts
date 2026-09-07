import { isOrchestrationMutation } from '../../../shared/orchestration-rpc-contract'
import { ORCHESTRATION_CONTRACT_VERSION } from '../../../shared/protocol-version'

export function createRuntimeOrchestrationMutationEnvelope(
  method: string,
  params: unknown,
  requestId?: string
): { orchestrationContractVersion: number; orchestrationRequestId: string } | Record<never, never> {
  if (!isOrchestrationMutation(method, params)) {
    return {}
  }
  return {
    orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
    orchestrationRequestId: requestId ?? crypto.randomUUID()
  }
}
