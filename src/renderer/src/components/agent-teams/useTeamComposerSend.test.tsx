// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useTeamComposerSend } from './useTeamComposerSend'

afterEach(cleanup)
const context = {
  paneKey: 'tab:leaf',
  targetPtyId: 'pty',
  draft: 'QA팀에게 검수해줘',
  disabled: false,
  hasAttachments: false
}

describe('team composer routing', () => {
  it('keeps ordinary chat sends synchronous', () => {
    const send = vi.fn()
    const clear = vi.fn()
    const hook = renderHook(() => useTeamComposerSend(send, () => false, context, clear))
    act(() => hook.result.current())
    expect(send).toHaveBeenCalledOnce()
    expect(clear).not.toHaveBeenCalled()
  })
  it('forwards a server no-match without consuming the draft', async () => {
    const send = vi.fn()
    const clear = vi.fn()
    const hook = renderHook(() =>
      useTeamComposerSend(send, () => Promise.resolve(false), context, clear)
    )
    await act(async () => hook.result.current())
    expect(send).toHaveBeenCalledOnce()
    expect(clear).not.toHaveBeenCalled()
  })
  it('sends one team request for repeated clicks and never writes the PTY', async () => {
    let resolve!: (value: boolean) => void
    const pending = new Promise<boolean>((settle) => {
      resolve = settle
    })
    const invoke = vi.fn(() => pending)
    const send = vi.fn()
    const clear = vi.fn()
    const hook = renderHook(() => useTeamComposerSend(send, invoke, context, clear))
    act(() => {
      hook.result.current()
      hook.result.current()
    })
    expect(invoke).toHaveBeenCalledOnce()
    await act(async () => resolve(true))
    expect(send).not.toHaveBeenCalled()
    expect(clear).toHaveBeenCalledWith('')
  })
  it('does not send an old unresolved message into a replacement pane', async () => {
    let resolve!: (value: boolean) => void
    const pending = new Promise<boolean>((settle) => {
      resolve = settle
    })
    const send = vi.fn()
    const clear = vi.fn()
    const hook = renderHook(
      ({ paneKey }) => useTeamComposerSend(send, () => pending, { ...context, paneKey }, clear),
      { initialProps: { paneKey: context.paneKey } }
    )
    act(() => hook.result.current())
    hook.rerender({ paneKey: 'other:leaf' })
    await act(async () => resolve(false))
    expect(send).not.toHaveBeenCalled()
    expect(clear).not.toHaveBeenCalled()
  })
  it('retains the existing attachment delivery path', () => {
    const invoke = vi.fn()
    const send = vi.fn()
    const hook = renderHook(() =>
      useTeamComposerSend(send, invoke, { ...context, hasAttachments: true }, vi.fn())
    )
    act(() => hook.result.current())
    expect(invoke).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledOnce()
  })
})
