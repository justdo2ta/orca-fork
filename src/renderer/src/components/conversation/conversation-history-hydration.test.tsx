// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { mergeHistory, selectedStorageKey } from './conversation-controller-state'
import { useConversation } from './use-conversation'

function session(
  id: string,
  updatedAt = 1,
  status: ConversationSession['status'] = 'idle'
): ConversationSession {
  return {
    id,
    title: id,
    agentId: 'codex',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: 1,
    updatedAt,
    status,
    messages: [],
    citations: []
  }
}
function client(): ConversationApi {
  return {
    list: vi.fn().mockResolvedValue([session('saved')]),
    get: vi.fn().mockResolvedValue(session('saved')),
    create: vi.fn(),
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

describe('history hydration and ordering', () => {
  it('restores the selected owner session even with the sidebar closed', async () => {
    localStorage.setItem(selectedStorageKey('host'), 'saved')
    const api = client()
    const view = renderHook(() =>
      useConversation(api, { ownerKey: 'host', listVisible: false, defaultAgentId: 'codex' })
    )
    await act(async () => {
      await Promise.resolve()
    })
    expect(view.result.current.session?.id).toBe('saved')
    expect(api.get).toHaveBeenCalledExactlyOnceWith('saved')
    expect(api.send).not.toHaveBeenCalled()
  })

  it('does not replace a draft written before the initial list response arrives', async () => {
    localStorage.setItem(selectedStorageKey('host'), 'saved')
    const api = client()
    let resolve!: (rows: ConversationSession[]) => void
    vi.mocked(api.list).mockReturnValue(
      new Promise((yes) => {
        resolve = yes
      })
    )
    const view = renderHook(() => useConversation(api, { ownerKey: 'host' }))
    act(() => view.result.current.setDraft('already typing'))
    await act(async () => {
      resolve([session('saved')])
    })
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.draft).toBe('already typing')
    expect(api.get).not.toHaveBeenCalled()
  })

  it('preserves streaming row positions and reorders on completion', () => {
    const before = [session('B', 20), session('A', 10, 'working')]
    const streaming = mergeHistory(before, [session('A', 30, 'working'), session('B', 20)])
    expect(streaming.map((row) => row.id)).toEqual(['B', 'A'])
    expect(streaming[1].updatedAt).toBe(30)
    const complete = mergeHistory(streaming, [session('A', 40), session('B', 20)])
    expect(complete.map((row) => row.id)).toEqual(['A', 'B'])
  })
})
