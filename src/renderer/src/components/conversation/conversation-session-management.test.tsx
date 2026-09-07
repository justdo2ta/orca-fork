// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { useConversation } from './use-conversation'
import { selectedStorageKey } from './conversation-controller-state'

function session(id: string): ConversationSession {
  return {
    id,
    title: id,
    agentId: 'codex',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 1,
    createdAt: 1,
    updatedAt: 1,
    status: 'idle',
    messages: [],
    citations: []
  }
}
function client(): ConversationApi {
  return {
    list: vi.fn().mockResolvedValue([session('A'), session('B')]),
    get: vi.fn().mockImplementation(async (id: string) => session(id)),
    rename: vi.fn().mockImplementation(async (id: string, title: string) => ({
      ...session(id),
      title,
      revision: 2
    })),
    delete: vi.fn().mockResolvedValue(undefined),
    create: vi.fn(),
    send: vi.fn(),
    stop: vi.fn(),
    capabilities: vi.fn(),
    projects: vi.fn()
  }
}
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('session title and removal state', () => {
  it.each(['rename', 'delete'] as const)(
    'preserves a completed %s when returning to its owner before or after completion',
    async (action) => {
      for (const returnFirst of [false, true]) {
        const apiA = client()
        const apiB = client()
        let finish!: () => void
        const wait = new Promise<void>((resolve) => {
          finish = resolve
        })
        const renamed = { ...session('A'), title: 'Changed A', revision: 2 }
        apiA.rename = async () => {
          await wait
          return renamed
        }
        apiA.delete = async () => {
          await wait
        }
        const view = renderHook(({ api, ownerKey }) => useConversation(api, { ownerKey }), {
          initialProps: { api: apiA, ownerKey: 'ownerA' }
        })
        await act(async () => {
          await view.result.current.open('A')
        })
        let result!: Promise<boolean>
        act(() => {
          result =
            action === 'rename'
              ? view.result.current.renameConversation('A', 'Changed A')
              : view.result.current.deleteConversation('A')
        })
        view.rerender({ api: apiB, ownerKey: 'ownerB' })
        if (returnFirst) {
          await act(async () => {
            view.rerender({ api: apiA, ownerKey: 'ownerA' })
          })
          expect(view.result.current.pending).toBe(true)
          await act(async () => {
            expect(await view.result.current.open('B')).toBe(false)
          })
        }
        vi.mocked(apiA.list).mockResolvedValue(
          action === 'rename' ? [renamed, session('B')] : [session('B')]
        )
        await act(async () => {
          finish()
          await result
        })
        if (!returnFirst) {
          expect(view.result.current.session).toBeNull()
          await act(async () => {
            view.rerender({ api: apiA, ownerKey: 'ownerA' })
          })
        }
        if (action === 'rename') {
          expect(view.result.current.session?.title).toBe('Changed A')
        } else {
          expect(view.result.current.session).toBeNull()
          expect(view.result.current.history.map((row) => row.id)).toEqual(['B'])
        }
        expect(view.result.current.pending).toBe(false)
        view.unmount()
        localStorage.clear()
      }
    }
  )

  it('renames another row without changing selection or draft, then updates an active title', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('A')
    })
    act(() => view.result.current.setDraft('draft A'))
    await act(async () => {
      expect(await view.result.current.renameConversation('B', '  New B  ')).toBe(true)
    })
    expect(api.rename).toHaveBeenCalledWith('B', 'New B')
    expect(view.result.current.history.find((row) => row.id === 'B')?.title).toBe('New B')
    expect(view.result.current.session?.id).toBe('A')
    expect(view.result.current.draft).toBe('draft A')
    await act(async () => {
      await view.result.current.renameConversation('A', 'New A')
    })
    expect(view.result.current.session?.title).toBe('New A')
    expect(view.result.current.draft).toBe('draft A')
  })

  it('keeps a failed deletion intact and restores the new draft after successful active deletion', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    act(() => view.result.current.setDraft('unsent new'))
    await act(async () => {
      await view.result.current.open('A')
    })
    vi.mocked(api.delete!).mockRejectedValueOnce(new Error('Disk failed'))
    await act(async () => {
      expect(await view.result.current.deleteConversation('A')).toBe(false)
    })
    expect(view.result.current.historyError).toBe('Disk failed')
    expect(view.result.current.session?.id).toBe('A')
    await act(async () => {
      await view.result.current.deleteConversation('B')
    })
    expect(view.result.current.session?.id).toBe('A')
    await act(async () => {
      await view.result.current.deleteConversation('A')
    })
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.history).toHaveLength(0)
    expect(view.result.current.draft).toBe('unsent new')
    expect(localStorage.getItem(selectedStorageKey('local'))).toBeNull()
  })

  it('does not resurrect a deleted row from an older in-flight list response', async () => {
    const api = client()
    const view = renderHook(() => useConversation(api))
    await act(async () => {
      await view.result.current.open('A')
    })
    let resolveList!: (rows: ConversationSession[]) => void
    vi.mocked(api.list).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve
      })
    )
    act(() => view.result.current.reload())
    await act(async () => {
      await view.result.current.deleteConversation('A')
    })
    await act(async () => {
      resolveList([session('A'), session('B')])
    })
    expect(view.result.current.history.map((row) => row.id)).toEqual(['B'])
    expect(view.result.current.session).toBeNull()
  })

  it('ignores completion from a previous owner and supports an old preload without mutations', async () => {
    const apiA = client()
    const apiB = client()
    let resolveRename!: (value: ConversationSession) => void
    vi.mocked(apiA.rename!).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRename = resolve
      })
    )
    const view = renderHook(({ api, ownerKey }) => useConversation(api, { ownerKey }), {
      initialProps: { api: apiA, ownerKey: 'ownerA' }
    })
    await act(async () => {
      await view.result.current.open('A')
    })
    let result!: Promise<boolean>
    act(() => {
      result = view.result.current.renameConversation('A', 'Changed')
    })
    view.rerender({ api: apiB, ownerKey: 'ownerB' })
    await act(async () => {
      resolveRename({ ...session('A'), title: 'Changed' })
      expect(await result).toBe(false)
    })
    expect(view.result.current.session).toBeNull()
    expect(view.result.current.history[0].title).toBe('A')
    delete apiB.delete
    await act(async () => {
      expect(await view.result.current.deleteConversation('A')).toBe(false)
    })
    expect(view.result.current.historyError).toContain('update Orca')
    expect(view.result.current.history).toHaveLength(2)
  })
})
