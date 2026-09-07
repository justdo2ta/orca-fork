import type { RuntimeOrchestrationEnvelope } from '../../shared/runtime-rpc-envelope'

export function definedRuntimeOrchestrationEnvelope(
  args: RuntimeOrchestrationEnvelope
): RuntimeOrchestrationEnvelope | undefined {
  if (
    args.orchestrationCapability === undefined &&
    args.orchestrationContractVersion === undefined &&
    args.orchestrationRequestId === undefined &&
    args.compatibilityInvocationId === undefined &&
    args.orchestrationCompatibilityEvidence === undefined
  ) {
    return undefined
  }
  return {
    orchestrationCapability: args.orchestrationCapability,
    orchestrationContractVersion: args.orchestrationContractVersion,
    orchestrationRequestId: args.orchestrationRequestId,
    compatibilityInvocationId: args.compatibilityInvocationId,
    orchestrationCompatibilityEvidence: args.orchestrationCompatibilityEvidence
  }
}
