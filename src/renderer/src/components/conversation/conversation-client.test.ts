import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createConversationClient } from './conversation-client'
import { assertRuntimeEnvironmentCapability, callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { replaceRuntimeEnvironmentRevisions } from '@/runtime/runtime-environment-revision'

vi.mock('@/runtime/runtime-rpc-client', () => ({
  assertRuntimeEnvironmentCapability: vi.fn(),
  callRuntimeRpc: vi.fn()
}))
vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))

beforeEach(() => {
  vi.clearAllMocks()
  replaceRuntimeEnvironmentRevisions([])
})

describe('conversation execution owner', () => {
  it('keeps the original pairing revision when an existing controller sends after re-pairing', async () => {
    const api = createConversationClient('host-a', 12)
    replaceRuntimeEnvironmentRevisions([{ id: 'host-a', createdAt: 1, pairingRevision: 13 }])
    await api.get('old-chat')
    expect(callRuntimeRpc).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'host-a' },
      'conversation.get',
      { id: 'old-chat' },
      { expectedEnvironmentPairingRevision: 12 }
    )
  })
  it('routes project lookup and question sends to the selected paired host', async () => {
    const api = createConversationClient('host-a')
    await api.projects('folder')
    await api.send({
      conversationId: 'chat',
      clientTurnId: 'turn',
      expectedRevision: 1,
      text: 'hello'
    })
    expect(assertRuntimeEnvironmentCapability).toHaveBeenCalledWith(
      'host-a',
      'conversation.v1',
      expect.any(String)
    )
    expect(callRuntimeRpc).toHaveBeenNthCalledWith(
      1,
      { kind: 'environment', environmentId: 'host-a' },
      'conversation.projects',
      { query: 'folder' },
      { expectedEnvironmentPairingRevision: undefined }
    )
    expect(callRuntimeRpc).toHaveBeenNthCalledWith(
      2,
      { kind: 'environment', environmentId: 'host-a' },
      'conversation.send',
      expect.objectContaining({ text: 'hello' }),
      { expectedEnvironmentPairingRevision: undefined }
    )
  })

  it('rejects old or disconnected hosts without falling back to local execution', async () => {
    vi.mocked(assertRuntimeEnvironmentCapability).mockRejectedValueOnce(
      new Error('Unsupported host')
    )
    await expect(createConversationClient('old-host').list()).rejects.toThrow('Unsupported host')
    expect(callRuntimeRpc).not.toHaveBeenCalled()
  })
})
