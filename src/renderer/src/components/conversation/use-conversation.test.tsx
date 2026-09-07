// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { useConversation } from './use-conversation'

function session(patch: Partial<ConversationSession> = {}): ConversationSession {
  return {
    id: 'chat-1',
    title: 'A question',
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
    create: vi.fn().mockResolvedValue(session()),
    get: vi.fn().mockResolvedValue(session()),
    send: vi
      .fn()
      .mockResolvedValue(session({ status: 'working', activeTurnId: 'turn-1', revision: 1 })),
    stop: vi.fn().mockResolvedValue(session({ status: 'stopped', revision: 2 }))
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settle) => {
    resolve = settle
  })
  return { promise, resolve }
}

const selection = { agentId: 'codex' as const, target: { kind: 'general' as const }, options: {} }

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('home conversation lifecycle', () => {
  it('does not restart an execution whose state is unverifiable', async () => {
    const api = client()
    vi.mocked(api.get).mockResolvedValue(
      session({ status: 'failed', executionVerdict: 'unverifiable' })
    )
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('chat-1')
    })
    await act(async () => {
      view.result.current.setDraft('try again')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(api.send).not.toHaveBeenCalled()
    expect(view.result.current.draft).toBe('try again')
  })

  it('sends without a project and blocks duplicate sends while create is pending', async () => {
    const api = client()
    const creation = deferred<ConversationSession>()
    vi.mocked(api.create).mockReturnValue(creation.promise)
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      view.result.current.setDraft('Explain this idea')
    })
    let sending!: Promise<void>
    act(() => {
      sending = view.result.current.send(selection)
      void view.result.current.send(selection)
    })
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(view.result.current.draft).toBe('Explain this idea')
    await act(async () => {
      creation.resolve(session())
      await sending
    })
    expect(api.projects).not.toHaveBeenCalled()
    expect(api.send).toHaveBeenCalledTimes(1)
    expect(view.result.current.draft).toBe('')
    expect(view.result.current.session?.status).toBe('working')
  })

  it('keeps the draft and turn identity after an uncertain send failure', async () => {
    const api = client()
    vi.mocked(api.send).mockRejectedValueOnce(new Error('Connection lost'))
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      view.result.current.setDraft('hello')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(view.result.current.draft).toBe('hello')
    expect(view.result.current.error).toBe('Connection lost')
    const firstRequest = vi.mocked(api.send).mock.calls[0][0]
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(vi.mocked(api.send).mock.calls[1][0].clientTurnId).toBe(firstRequest.clientTurnId)
    expect(api.create).toHaveBeenCalledTimes(1)
  })

  it('drops an old poll result after starting a new conversation', async () => {
    vi.useFakeTimers()
    const api = client()
    const oldPoll = deferred<ConversationSession>()
    vi.mocked(api.get).mockReturnValue(oldPoll.promise)
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      view.result.current.setDraft('first')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(api.get).toHaveBeenCalledTimes(1)
    act(() => view.result.current.newConversation())
    await act(async () => {
      oldPoll.resolve(
        session({ messages: [{ id: 'm', role: 'assistant', text: 'old response', createdAt: 2 }] })
      )
      await oldPoll.promise
    })
    expect(view.result.current.session).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('restores the question when an accepted turn fails asynchronously', async () => {
    vi.useFakeTimers()
    const api = client()
    vi.mocked(api.get).mockResolvedValue(
      session({ status: 'failed', revision: 2, error: 'Agent failed' })
    )
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      view.result.current.setDraft('keep this question')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(view.result.current.session?.status).toBe('failed')
    expect(view.result.current.draft).toBe('keep this question')
  })

  it('opens persisted history without spawning or sending, and resumes only on send', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('chat-1')
    })
    expect(api.create).not.toHaveBeenCalled()
    expect(api.send).not.toHaveBeenCalled()
    await act(async () => {
      view.result.current.setDraft('follow up')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    expect(api.create).not.toHaveBeenCalled()
    expect(api.send).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'chat-1', text: 'follow up' })
    )
  })

  it('waits for the owning service before reporting stop', async () => {
    const api = client()
    const stopped = deferred<ConversationSession>()
    vi.mocked(api.stop).mockReturnValue(stopped.promise)
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      view.result.current.setDraft('hello')
    })
    await act(async () => {
      await view.result.current.send(selection)
    })
    let stopping!: Promise<void>
    act(() => {
      stopping = view.result.current.stop()
    })
    expect(view.result.current.session?.status).toBe('working')
    await act(async () => {
      stopped.resolve(session({ status: 'stopped', revision: 2 }))
      await stopping
    })
    expect(view.result.current.session?.status).toBe('stopped')
    expect(api.stop).toHaveBeenCalledWith('chat-1', 'turn-1')
  })
})
