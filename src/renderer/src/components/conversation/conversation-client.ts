import { assertRuntimeEnvironmentCapability } from '@/runtime/rpc/compatibility/runtime-capability-proof'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { translate } from '@/i18n/i18n'
import type { ConversationApi } from '../../../../shared/conversation-types'
import { captureRuntimeEnvironmentRequestRevision } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'

export function createConversationClient(
  environmentId: string | null,
  pairingRevision?: number
): ConversationApi {
  if (!environmentId) {
    return window.api.conversation
  }
  const call = async <T>(method: string, params?: unknown, management = false): Promise<T> => {
    const expectedEnvironmentPairingRevision = captureRuntimeEnvironmentRequestRevision(
      environmentId,
      pairingRevision
    )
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
