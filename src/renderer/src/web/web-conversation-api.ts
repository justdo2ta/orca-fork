import type { ConversationApi } from '../../../shared/conversation-types'
import { translate } from '@/i18n/i18n'
import { assertRuntimeEnvironmentCapability, callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { captureRuntimeEnvironmentRequestRevision } from '@/runtime/runtime-environment-revision'

export function createWebConversationApi(getEnvironmentId: () => string): ConversationApi {
  const call = async <T>(method: string, params?: unknown, management = false): Promise<T> => {
    const environmentId = getEnvironmentId()
    const expectedEnvironmentPairingRevision =
      captureRuntimeEnvironmentRequestRevision(environmentId)
    await assertRuntimeEnvironmentCapability(
      environmentId,
      management ? 'conversation.manage.v1' : 'conversation.v1',
      management
        ? translate(
            'conversation.managementUnsupported',
            'Update this Orca host to rename or delete conversations.'
          )
        : translate(
            'conversation.runtimeUnsupported',
            'This remote Orca version does not support conversations. Update the remote host to continue.'
          )
    )
    if (getEnvironmentId() !== environmentId) {
      throw new Error('The paired Orca server changed while the request was in progress.')
    }
    return callRuntimeRpc<T>({ kind: 'environment', environmentId }, method, params, {
      expectedEnvironmentPairingRevision
    })
  }
  return {
    capabilities: (target) => call('conversation.capabilities', target),
    projects: (query) => call('conversation.projects', { query }),
    list: () => call('conversation.list'),
    get: (id) => call('conversation.get', { id }),
    rename: (id, title) => call('conversation.rename', { id, title }, true),
    delete: async (id) => {
      await call('conversation.delete', { id }, true)
    },
    create: (args) => call('conversation.create', args),
    send: (args) => call('conversation.send', args),
    stop: (id, turnId) => call('conversation.stop', { id, turnId })
  }
}
