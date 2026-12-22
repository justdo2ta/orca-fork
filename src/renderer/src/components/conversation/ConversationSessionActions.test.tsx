// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { ConversationSummary } from '../../../../shared/conversation-types'
import { ConversationSessionList } from './ConversationSessionList'
import { ConversationSidebarPanels } from '../sidebar/ConversationSidebarPanels'

const context = vi.hoisted(() => ({
  ownerKey: 'local',
  historyView: { query: '', scrollTop: 0 },
  chat: {
    history: [] as ConversationSummary[],
    session: null as ConversationSummary | null,
    pending: false,
    historyLoading: false,
    historyError: '',
    reload: vi.fn(),
    renameConversation: vi.fn(),
    deleteConversation: vi.fn()
  },
  sidebarMode: 'conversations',
  setSidebarMode: vi.fn(),
  openConversation: vi.fn(),
  newConversation: vi.fn()
}))
vi.mock('./ConversationProvider', () => ({
  useConversationContext: () => context,
  useOptionalConversationContext: () => context
}))
vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({}) }))
vi.mock('@/lib/agent-catalog/agent-catalog', () => ({
  getAgentCatalog: () => [{ id: 'claude', label: 'Claude' }]
}))

function summary(id: string, overrides: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id,
    title: id,
    agentId: 'claude',
    target: { kind: 'general' },
    targetLabel: 'General',
    options: {},
    revision: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: 'idle',
    ...overrides
  }
}
function list(): React.JSX.Element {
  return (
    <TooltipProvider>
      <ConversationSessionList />
    </TooltipProvider>
  )
}
async function openAction(action: 'Rename' | 'Delete'): Promise<HTMLElement> {
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Question B Claude · General' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: action }))
  return screen.findByRole('dialog')
}
beforeEach(() => {
  vi.resetAllMocks()
  context.ownerKey = 'local'
  context.historyView = { query: '', scrollTop: 0 }
  context.chat.history = [summary('Question A'), summary('Question B')]
  context.chat.session = context.chat.history[0]
  context.chat.historyError = ''
  context.chat.pending = false
  context.chat.renameConversation.mockResolvedValue(true)
  context.chat.deleteConversation.mockResolvedValue(true)
})
afterEach(async () => {
  cleanup()
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
})

describe('conversation session actions', () => {
  it('right-clicks an unselected session without opening it and cancels rename without saving', async () => {
    render(list())
    const dialog = await openAction('Rename')
    const input = within(dialog).getByRole('textbox') as HTMLInputElement
    expect(context.openConversation).not.toHaveBeenCalled()
    expect(input.value).toBe('Question B')
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
    fireEvent.change(input, { target: { value: 'Changed' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(context.chat.renameConversation).not.toHaveBeenCalled()
  })

  it('rejects blank titles and submits the trimmed title for the context target', async () => {
    render(list())
    const dialog = await openAction('Rename')
    const input = within(dialog).getByRole('textbox')
    fireEvent.change(input, { target: { value: '   ' } })
    expect(
      (within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
    ).toBe(true)
    fireEvent.submit(input.closest('form')!)
    expect(context.chat.renameConversation).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '  Updated title  ' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(context.chat.renameConversation).toHaveBeenCalledWith('Question B', 'Updated title')
    expect(context.openConversation).not.toHaveBeenCalled()
  })

  it('keeps a failed rename open with its input and server error for retry', async () => {
    context.chat.renameConversation.mockImplementation(async () => {
      context.chat.historyError = 'Remote host unavailable'
      return false
    })
    const view = render(list())
    const dialog = await openAction('Rename')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Retry title' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(within(dialog).getByRole('alert')).toBeTruthy())
    view.rerender(list())
    expect(within(dialog).getByRole('alert').textContent).toBe('Remote host unavailable')
    expect((within(dialog).getByRole('textbox') as HTMLInputElement).value).toBe('Retry title')
    context.chat.renameConversation.mockResolvedValue(true)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('requires delete confirmation and deletes only the context target', async () => {
    render(list())
    let dialog = await openAction('Delete')
    expect(within(dialog).getByText('Question B')).toBeTruthy()
    expect(context.chat.deleteConversation).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(context.chat.deleteConversation).not.toHaveBeenCalled()
    dialog = await openAction('Delete')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(context.chat.deleteConversation).toHaveBeenCalledExactlyOnceWith('Question B')
    expect(context.chat.session?.id).toBe('Question A')
    expect(context.openConversation).not.toHaveBeenCalled()
  })

  it('keeps failed deletion open with an inline error', async () => {
    context.chat.deleteConversation.mockRejectedValue(new Error('Delete failed'))
    render(list())
    const dialog = await openAction('Delete')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toBe('Delete failed'))
    expect(screen.getByRole('dialog')).toBe(dialog)
  })

  it('disables deletion for responding sessions and explains how to proceed', async () => {
    context.chat.history[1] = summary('Question B', { status: 'working' })
    render(list())
    fireEvent.contextMenu(
      screen.getByRole('button', { name: 'Question B Claude · General Responding' })
    )
    const item = await screen.findByRole('menuitem', { name: 'Delete' })
    expect(item.getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText('Stop the response before deleting this conversation.')).toBeTruthy()
    fireEvent.click(item)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(context.chat.deleteConversation).not.toHaveBeenCalled()
  })

  it('explains record-only deletion when execution is unverifiable', async () => {
    context.chat.history[1] = summary('Question B', {
      status: 'failed',
      executionVerdict: 'unverifiable'
    })
    render(list())
    fireEvent.contextMenu(
      screen.getByRole('button', { name: 'Question B Claude · General State unavailable' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const dialog = await screen.findByRole('dialog')
    expect(
      within(dialog).getByText(
        'Only the saved record is deleted. This does not confirm that remote work has stopped.'
      )
    ).toBeTruthy()
    expect(
      (within(dialog).getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled
    ).toBe(false)
  })

  it.each([{ key: 'ContextMenu' }, { key: 'F10', shiftKey: true }])(
    'opens with keyboard $key without selecting the session',
    async (key) => {
      render(list())
      const row = screen.getByRole('button', { name: 'Question B Claude · General' })
      row.focus()
      fireEvent.keyDown(row, key)
      expect(await screen.findByRole('menuitem', { name: 'Rename' })).toBeTruthy()
      expect(context.openConversation).not.toHaveBeenCalled()
    }
  )

  it('blocks repeated submissions while the remote action is pending', async () => {
    let finish: (value: boolean) => void = () => {}
    context.chat.renameConversation.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve
      })
    )
    render(list())
    const dialog = await openAction('Rename')
    const form = within(dialog).getByRole('textbox').closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(context.chat.renameConversation).toHaveBeenCalledOnce()
    expect(
      (within(dialog).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(
      (within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled
    ).toBe(true)
    finish(true)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('blocks deletion if a response starts after confirmation opens', async () => {
    const view = render(list())
    const dialog = await openAction('Delete')
    context.chat.history[1] = summary('Question B', { status: 'working' })
    view.rerender(list())
    expect(
      (within(dialog).getByRole('button', { name: 'Delete' }) as HTMLButtonElement).disabled
    ).toBe(true)
    fireEvent.submit(within(dialog).getByRole('button', { name: 'Delete' }).closest('form')!)
    expect(context.chat.deleteConversation).not.toHaveBeenCalled()
  })

  it('discards an open dialog when switching hosts', async () => {
    const panels = () => (
      <TooltipProvider>
        <ConversationSidebarPanels visible>
          <div>Projects</div>
        </ConversationSidebarPanels>
      </TooltipProvider>
    )
    const view = render(panels())
    await openAction('Rename')
    context.ownerKey = 'remote'
    context.historyView = { query: '', scrollTop: 0 }
    view.rerender(panels())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(context.chat.renameConversation).not.toHaveBeenCalled()
  })
})
