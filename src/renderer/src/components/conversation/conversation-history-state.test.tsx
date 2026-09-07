// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { selectedStorageKey } from './conversation-controller-state'
import { useConversation } from './use-conversation'

function session(id: string, patch: Partial<ConversationSession> = {}): ConversationSession {
  return {
    id,
    title: id,
    agentId: 'codex',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: 1,
    updatedAt: 1,
    status: 'idle',
    messages: [],
    citations: [],
    ...patch
  }
}
function client(): ConversationApi {
  return {
    list: vi.fn().mockResolvedValue([]),
    projects: vi.fn().mockResolvedValue([]),
    capabilities: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue(session('A')),
    get: vi.fn().mockImplementation(async (id: string) => session(id)),
    send: vi
      .fn()
      .mockResolvedValue(session('A', { status: 'working', revision: 1, activeTurnId: 'turn' })),
    stop: vi.fn().mockResolvedValue(session('A', { status: 'stopped' }))
  }
}
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (cause: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const selection = { agentId: 'codex' as const, target: { kind: 'general' as const }, options: {} }
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

describe('conversation sidebar state', () => {
  it('restores A and B drafts and does not clear the selected conversation', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('A')
    })
    act(() => view.result.current.setDraft('draft A'))
    await act(async () => {
      await view.result.current.open('A')
    })
    expect(view.result.current.draft).toBe('draft A')
    expect(api.get).toHaveBeenCalledTimes(1)
    await act(async () => {
      await view.result.current.open('B')
    })
    act(() => view.result.current.setDraft('draft B'))
    await act(async () => {
      await view.result.current.open('A')
    })
    expect(view.result.current.draft).toBe('draft A')
    await act(async () => {
      await view.result.current.open('B')
    })
    expect(view.result.current.draft).toBe('draft B')
  })

  it('preserves a new draft together with Agent, options and project selection', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    const project = {
      projectId: 'p',
      setupId: 's',
      label: 'Project',
      path: '/project',
      hostLabel: 'Local',
      supported: true
    }
    act(() => {
      view.result.current.setDraft('new question')
      view.result.current.setDraftSelection({
        agentId: 'claude',
        options: { effortId: 'high' },
        project
      })
      view.result.current.newConversation()
    })
    await act(async () => {
      await view.result.current.open('A')
    })
    act(() => view.result.current.newConversation())
    expect(view.result.current.draft).toBe('new question')
    expect(view.result.current.draftSelection).toEqual({
      agentId: 'claude',
      options: { effortId: 'high' },
      project
    })
  })

  it('keeps the idempotency key after a failed send and a round trip through B', async () => {
    const api = client()
    vi.mocked(api.send).mockRejectedValueOnce(new Error('Offline'))
    const view = renderHook(() => useConversation(api))
    act(() => view.result.current.setDraft('question'))
    await act(async () => {
      await view.result.current.send(selection)
    })
    const first = vi.mocked(api.send).mock.calls[0][0]
    await act(async () => {
      await view.result.current.open('B')
    })
    await act(async () => {
      await view.result.current.open('A')
    })
    expect(view.result.current.draft).toBe('question')
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(vi.mocked(api.send).mock.calls[1][0].clientTurnId).toBe(first.clientTurnId)
    expect(api.create).toHaveBeenCalledTimes(1)
  })

  it('preserves creation identity after an uncertain create and new-draft navigation', async () => {
    const api = client()
    vi.mocked(api.create).mockRejectedValueOnce(new Error('Offline'))
    const view = renderHook(() => useConversation(api))
    act(() => view.result.current.setDraft('question'))
    await act(async () => {
      await view.result.current.send(selection)
    })
    const first = vi.mocked(api.create).mock.calls[0][0]
    await act(async () => {
      await view.result.current.open('B')
    })
    act(() => view.result.current.newConversation())
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(vi.mocked(api.create).mock.calls[1][0].clientRequestId).toBe(first.clientRequestId)
  })

  it('keeps the current conversation and draft if selecting another session fails', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('A')
    })
    act(() => view.result.current.setDraft('keep'))
    vi.mocked(api.get).mockRejectedValueOnce(new Error('Cannot open B'))
    await act(async () => {
      expect(await view.result.current.open('B')).toBe(false)
    })
    expect(view.result.current.session?.id).toBe('A')
    expect(view.result.current.draft).toBe('keep')
    expect(view.result.current.historyError).toBe('Cannot open B')
  })

  it('fences stale owner failures and finalizers while preserving each owner draft', async () => {
    const apiA = client()
    const apiB = client()
    const oldRead = deferred<ConversationSession>()
    const newRead = deferred<ConversationSession>()
    vi.mocked(apiA.get).mockReturnValueOnce(oldRead.promise)
    vi.mocked(apiB.get).mockReturnValueOnce(newRead.promise)
    const view = renderHook(({ owner, api }) => useConversation(api, { ownerKey: owner }), {
      initialProps: { owner: 'owner A', api: apiA }
    })
    act(() => view.result.current.setDraft('owner A draft'))
    let openingA!: Promise<boolean>
    act(() => {
      openingA = view.result.current.open('A')
    })
    view.rerender({ owner: 'owner B', api: apiB })
    expect(view.result.current.pending).toBe(false)
    let openingB!: Promise<boolean>
    act(() => {
      view.result.current.setDraft('owner B draft')
      openingB = view.result.current.open('B')
    })
    await act(async () => {
      oldRead.reject(new Error('Old failure'))
      await openingA
    })
    expect(view.result.current.pending).toBe(true)
    expect(view.result.current.historyError).toBeNull()
    await act(async () => {
      newRead.resolve(session('B'))
      await openingB
    })
    view.rerender({ owner: 'owner A', api: apiA })
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.draft).toBe('owner A draft')
    expect(view.result.current.pending).toBe(false)
  })

  it('does not send after a create result arrives from an inactive API', async () => {
    const apiA = client()
    const apiB = client()
    const create = deferred<ConversationSession>()
    vi.mocked(apiA.create).mockReturnValueOnce(create.promise)
    const view = renderHook(({ api }) => useConversation(api, { ownerKey: 'same-owner' }), {
      initialProps: { api: apiA }
    })
    act(() => view.result.current.setDraft('question'))
    let sending!: Promise<void>
    act(() => {
      sending = view.result.current.send(selection)
    })
    view.rerender({ api: apiB })
    await act(async () => {
      create.resolve(session('old'))
      await sending
    })
    expect(apiA.send).not.toHaveBeenCalled()
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.draft).toBe('question')
    expect(view.result.current.pending).toBe(false)
  })

  it('refreshes a working inactive session by summaries only and restores failed text on return', async () => {
    vi.useFakeTimers()
    const api = client()
    const working = session('A', { status: 'working', revision: 1 })
    vi.mocked(api.list).mockResolvedValue([working, session('B')])
    const view = renderHook(() => useConversation(api))
    act(() => view.result.current.setDraft('submitted question'))
    await act(async () => {
      await view.result.current.send(selection)
    })
    await act(async () => {
      await view.result.current.open('B')
    })
    const getCount = vi.mocked(api.get).mock.calls.length
    const failed = session('A', { status: 'failed', revision: 2 })
    vi.mocked(api.list).mockResolvedValue([failed, session('B')])
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(api.get).toHaveBeenCalledTimes(getCount)
    expect(view.result.current.history.find((row) => row.id === 'A')?.status).toBe('failed')
    vi.mocked(api.get).mockResolvedValueOnce(failed)
    await act(async () => {
      await view.result.current.open('A')
    })
    expect(view.result.current.draft).toBe('submitted question')
    expect(api.stop).not.toHaveBeenCalled()
  })

  it('restores only the selected id for the owner and never executes a saved session', async () => {
    const api = client()
    localStorage.setItem(selectedStorageKey('host'), 'B')
    vi.mocked(api.list).mockResolvedValue([session('A'), session('B')])
    const view = renderHook(() => useConversation(api, { ownerKey: 'host' }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(view.result.current.session?.id).toBe('B')
    expect(api.get).toHaveBeenCalledExactlyOnceWith('B')
    expect(api.create).not.toHaveBeenCalled()
    expect(api.send).not.toHaveBeenCalled()
  })
})
