import { callAbortableRuntimeEnvironment } from './abortable-runtime-environment-call'
import type { RuntimeOrchestrationEnvelope } from '../../../shared/runtime-rpc-envelope'

function definedOrchestrationEnvelope(
  value: RuntimeOrchestrationEnvelope
): RuntimeOrchestrationEnvelope {
  return {
    ...(value.orchestrationCapability === undefined
      ? {}
      : { orchestrationCapability: value.orchestrationCapability }),
    ...(value.orchestrationContractVersion === undefined
      ? {}
      : { orchestrationContractVersion: value.orchestrationContractVersion }),
    ...(value.orchestrationRequestId === undefined
      ? {}
      : { orchestrationRequestId: value.orchestrationRequestId }),
    ...(value.compatibilityInvocationId === undefined
      ? {}
      : { compatibilityInvocationId: value.compatibilityInvocationId }),
    ...(value.orchestrationCompatibilityEvidence === undefined
      ? {}
      : { orchestrationCompatibilityEvidence: value.orchestrationCompatibilityEvidence })
  }
}

export async function callRuntimeEnvironmentWithRevision(
  args: {
    environmentId: string
    method: string
    params: unknown
    timeoutMs?: number
    signal?: AbortSignal
    expectedEnvironmentPairingRevision?: number
  } & RuntimeOrchestrationEnvelope
): Promise<unknown> {
  const orchestrationEnvelope = definedOrchestrationEnvelope(args)
  if (args.signal) {
    return callAbortableRuntimeEnvironment(
      args.environmentId,
      args.method,
      args.params,
      args.timeoutMs,
      args.signal,
      args.expectedEnvironmentPairingRevision,
      orchestrationEnvelope
    )
  }
  return window.api.runtimeEnvironments.call({
    selector: args.environmentId,
    method: args.method,
    params: args.params,
    timeoutMs: args.timeoutMs,
    expectedEnvironmentPairingRevision: args.expectedEnvironmentPairingRevision,
    ...orchestrationEnvelope
  })
}
