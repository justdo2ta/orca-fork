import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RuntimeRpcResponse } from '../../../shared/runtime-rpc-envelope'
import {
  RUNTIME_PROTOCOL_VERSION,
  MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION
} from '../../../shared/protocol-version'
import {
  encodePairingCode,
  installApi,
  installBrowserGlobals,
  writeStoredRuntimeEnvironment
} from './web-preload-api-test-harness'

describe('web home conversation API', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.doUnmock('./web-runtime-client')
  })

  function runtime(capabilities: string[], onStatus?: () => Promise<void>) {
    const calls: { method: string; params: unknown }[] = []
    vi.doMock('./web-runtime-client', () => ({
      WebRuntimeClient: class {
        async call(method: string, params?: unknown): Promise<RuntimeRpcResponse<unknown>> {
          calls.push({ method, params })
          if (method === 'status.get') {
            await onStatus?.()
          }
          return {
            id: `call-${calls.length}`,
            ok: true,
            result:
              method === 'status.get'
                ? {
                    runtimeProtocolVersion: RUNTIME_PROTOCOL_VERSION,
                    minCompatibleRuntimeClientVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
                    capabilities
                  }
                : { method, params },
            _meta: { runtimeId: 'host-1' }
          }
        }
        close(): void {}
      }
    }))
    return calls
  }

  it('provides every namespace method and routes default-owner web conversations through paired RPC', async () => {
    const calls = runtime(['conversation.v1', 'conversation.manage.v1'])
    const globals = installBrowserGlobals()
    writeStoredRuntimeEnvironment(globals.storage)
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    const api = globals.window.api.conversation
    expect(Object.keys(api).sort()).toEqual([
      'capabilities',
      'create',
      'delete',
      'get',
      'list',
      'projects',
      'rename',
      'send',
      'stop'
    ])
    await api.capabilities({ kind: 'general' })
    await api.projects('folder')
    await api.list()
    await api.get('chat-1')
    const create = {
      clientRequestId: 'request-1',
      agentId: 'codex' as const,
      target: { kind: 'general' as const },
      options: {}
    }
    await api.create(create)
    const send = {
      conversationId: 'chat-1',
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'hello'
    }
    await api.send(send)
    await api.stop('chat-1', 'turn-1')
    await api.rename!('chat-1', 'Updated title')
    await api.delete!('chat-1')
    expect(calls[0].method).toBe('status.get')
    expect(calls.filter((call) => call.method.startsWith('conversation.'))).toEqual([
      { method: 'conversation.capabilities', params: { kind: 'general' } },
      { method: 'conversation.projects', params: { query: 'folder' } },
      { method: 'conversation.list', params: undefined },
      { method: 'conversation.get', params: { id: 'chat-1' } },
      { method: 'conversation.create', params: create },
      { method: 'conversation.send', params: send },
      { method: 'conversation.stop', params: { id: 'chat-1', turnId: 'turn-1' } },
      { method: 'conversation.rename', params: { id: 'chat-1', title: 'Updated title' } },
      { method: 'conversation.delete', params: { id: 'chat-1' } }
    ])
  })

  it('blocks an older host before dispatching conversation methods', async () => {
    const calls = runtime([])
    const globals = installBrowserGlobals()
    writeStoredRuntimeEnvironment(globals.storage)
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    await expect(globals.window.api.conversation.list()).rejects.toThrow(
      'does not support conversations'
    )
    expect(calls.map((call) => call.method)).toEqual(['status.get'])
  })

  it('keeps history readable when the host does not support session management', async () => {
    const calls = runtime(['conversation.v1'])
    const globals = installBrowserGlobals()
    writeStoredRuntimeEnvironment(globals.storage)
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    await globals.window.api.conversation.list()
    await expect(globals.window.api.conversation.rename!('chat', 'Title')).rejects.toThrow('Update')
    await expect(globals.window.api.conversation.delete!('chat')).rejects.toThrow('Update')
    expect(calls.filter((call) => call.method.startsWith('conversation.'))).toEqual([
      { method: 'conversation.list', params: undefined }
    ])
  })

  it('rejects an unpaired browser with an actionable error instead of resolving the fallback proxy', async () => {
    const { api } = await installApi()
    await expect(api.conversation.list()).rejects.toThrow('Pair this web client')
  })

  it('does not send to a replacement host after the capability probe', async () => {
    let replaceOwner!: () => Promise<void>
    const calls = runtime(['conversation.v1'], () => replaceOwner())
    const globals = installBrowserGlobals()
    writeStoredRuntimeEnvironment(globals.storage)
    const { installWebPreloadApi } = await import('./web-preload-api')
    installWebPreloadApi()
    replaceOwner = async () => {
      await globals.window.api.runtimeEnvironments.addFromPairingCode({
        name: 'Replacement host',
        pairingCode: encodePairingCode({ publicKeyB64: 'replacement-key' })
      })
    }
    await expect(
      globals.window.api.conversation.send({
        conversationId: 'chat-1',
        clientTurnId: 'turn-1',
        expectedRevision: 0,
        text: 'hello'
      })
    ).rejects.toThrow('paired Orca server changed')
    expect(calls.some((call) => call.method === 'conversation.send')).toBe(false)
  })
})
