import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

/** 실행 호스트가 처리 결과를 요청 단위로 보관하도록 쓰기마다 새 요청 ID를 붙인다. */
export function callOrchestrationWrite<TResult>(
  target: RuntimeClientTarget,
  method: string,
  params: unknown
): Promise<TResult> {
  return callRuntimeRpc<TResult>(target, method, params, {
    orchestrationRequestId: createNonSecureContextUuid()
  })
}
