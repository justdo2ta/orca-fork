// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { selectedStorageKey } from './conversation-controller-state'
import { useConversation } from './use-conversation'

function session(): ConversationSession {
  return {
    id: 'saved',
    title: 'Saved',
    agentId: 'codex',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: 1,
    updatedAt: 1,
    status: 'idle',
    messages: [],
    citations: []
  }
}
function client(): ConversationApi {
  return {
    list: vi.fn().mockResolvedValue([session()]),
    get: vi.fn().mockResolvedValue(session()),
    create: vi.fn().mockRejectedValue(new Error('Reply lost')),
    send: vi.fn(),
    stop: vi.fn(),
    projects: vi.fn(),
    capabilities: vi.fn()
  }
}
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('conversation recovery boundaries', () => {
  it('changes create identity only when retrying with different Agent or options', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    act(() => view.result.current.setDraft('question'))
    const original = {
      agentId: 'codex' as const,
      target: { kind: 'general' as const },
      options: {}
    }
    await act(async () => {
      await view.result.current.send(original)
    })
    const first = vi.mocked(api.create).mock.calls[0][0].clientRequestId
    const changed = { ...original, agentId: 'claude' as const, options: { effortId: 'high' } }
    act(() =>
      view.result.current.setDraftSelection({
        agentId: changed.agentId,
        options: changed.options,
        project: null
      })
    )
    await act(async () => {
      await view.result.current.send(changed)
    })
    const second = vi.mocked(api.create).mock.calls[1][0].clientRequestId
    expect(second).not.toBe(first)
    await act(async () => {
      await view.result.current.send(changed)
    })
    expect(vi.mocked(api.create).mock.calls[2][0].clientRequestId).toBe(second)
    expect(view.result.current.draft).toBe('question')
  })

  it('keeps the user draft selected when returning to an owner before initial hydration finishes', async () => {
    localStorage.setItem(selectedStorageKey('A'), 'saved')
    const apiA = client()
    const apiB = client()
    let resolveInitial!: (rows: ConversationSession[]) => void
    vi.mocked(apiA.list).mockReturnValueOnce(
      new Promise((yes) => {
        resolveInitial = yes
      })
    )
    const view = renderHook(({ owner, api }) => useConversation(api, { ownerKey: owner }), {
      initialProps: { owner: 'A', api: apiA }
    })
    act(() => view.result.current.setDraft('owner A typing'))
    view.rerender({ owner: 'B', api: apiB })
    await act(async () => {
      await Promise.resolve()
    })
    view.rerender({ owner: 'A', api: apiA })
    await act(async () => {
      await Promise.resolve()
      resolveInitial([session()])
    })
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.draft).toBe('owner A typing')
    expect(apiA.get).not.toHaveBeenCalled()
  })
})
