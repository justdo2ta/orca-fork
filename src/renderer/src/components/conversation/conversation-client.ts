import { assertRuntimeEnvironmentCapability, callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { translate } from '@/i18n/i18n'
import type { ConversationApi } from '../../../../shared/conversation-types'
import { captureRuntimeEnvironmentRequestRevision } from '@/runtime/runtime-environment-revision'

export function createConversationClient(
  environmentId: string | null,
  pairingRevision?: number
): ConversationApi {
  if (!environmentId) {
    return window.api.conversation
  }
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const expectedEnvironmentPairingRevision = captureRuntimeEnvironmentRequestRevision(
      environmentId,
      pairingRevision
    )
    await assertRuntimeEnvironmentCapability(
      environmentId,
      'conversation.v1',
      translate(
        'conversation.runtimeUnsupported',
        'This remote Orca version does not support conversations. Update the remote host to continue.'
      )
    )
    return callRuntimeRpc<T>({ kind: 'environment', environmentId }, method, params, {
      expectedEnvironmentPairingRevision
    })
  }
  return {
    capabilities: (target) => call('conversation.capabilities', target),
    projects: (query) => call('conversation.projects', { query }),
    list: () => call('conversation.list'),
    get: (id) => call('conversation.get', { id }),
    create: (args) => call('conversation.create', args),
    send: (args) => call('conversation.send', args),
    stop: (id, turnId) => call('conversation.stop', { id, turnId })
  }
}
