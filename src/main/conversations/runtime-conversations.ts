import type { Store } from '../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { ConversationService } from './conversation-service'
import { createConversationService } from './create-conversation-service'

const services = new WeakMap<object, () => ConversationService>()

/** 데스크톱과 orcad가 각자의 저장소로 등록한다. 서비스는 처음 쓸 때 만든다. */
export function registerRuntimeConversations(runtime: OrcaRuntimeService, store: Store): void {
  let service: ConversationService | undefined
  services.set(runtime, () => {
    service ??= createConversationService(store, store.getProfileStorageDirectory(), () =>
      runtime.getCommitMessageAgentEnvironmentResolvers()
    )
    return service
  })
}

export function runtimeConversations(runtime: object): ConversationService {
  const service = services.get(runtime)
  if (!service) {
    throw new Error('Conversations are not available on this Orca host.')
  }
  return service()
}
