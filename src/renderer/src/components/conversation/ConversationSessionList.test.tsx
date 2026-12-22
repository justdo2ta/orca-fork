// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
    reload: vi.fn()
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
beforeEach(() => {
  vi.clearAllMocks()
  context.sidebarMode = 'conversations'
  context.ownerKey = 'local'
  context.historyView = { query: '', scrollTop: 0 }
  context.chat.history = [summary('Question A'), summary('Question B')]
  context.chat.session = context.chat.history[0]
  context.chat.historyError = ''
  context.chat.historyLoading = false
  context.chat.pending = false
})
afterEach(cleanup)

describe('conversation session sidebar', () => {
  it('opens a title with one click and marks the selected session', () => {
    render(list())
    const selected = screen.getByRole('button', { name: 'Question A Claude · General' })
    expect(selected.getAttribute('aria-current')).toBe('page')
    fireEvent.click(screen.getByRole('button', { name: 'Question B Claude · General' }))
    expect(context.openConversation).toHaveBeenCalledWith('Question B')
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }))
    expect(context.newConversation).toHaveBeenCalledOnce()
  })

  it('searches project names without date headings and restores the full list when cleared', () => {
    context.chat.history[1] = summary('Question B', {
      target: { kind: 'project', projectId: 'p', setupId: 's' },
      targetLabel: 'orca-fork'
    })
    render(list())
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'orca' } })
    expect(screen.queryByText('Question A')).toBeNull()
    expect(screen.getByText('Question B')).toBeTruthy()
    expect(screen.queryByText('Today')).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } })
    expect(screen.getByText('No matching conversations.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getByText('Question A')).toBeTruthy()
    expect(screen.getByText('Today')).toBeTruthy()
  })

  it('distinguishes a host failure from empty history and provides retry', () => {
    context.chat.history = []
    context.chat.historyError = 'Host disconnected'
    render(list())
    expect(screen.getByRole('alert').textContent).toContain('Host disconnected')
    expect(screen.queryByText('No conversations yet.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Refresh list' }))
    expect(context.chat.reload).toHaveBeenCalledOnce()
  })

  it('labels unknown execution before failed status and allows switching while responding', () => {
    context.chat.history = [
      summary('Running', { status: 'working' }),
      summary('Lost', { status: 'failed', executionVerdict: 'unverifiable' })
    ]
    render(list())
    expect(screen.getByText('Responding')).toBeTruthy()
    expect(screen.getByText('State unavailable')).toBeTruthy()
    expect(screen.queryByText('Response failed')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Running Claude · General Responding' }))
    expect(context.openConversation).toHaveBeenCalledWith('Running')
  })

  it('keeps search and scroll mounted when switching the list tab or collapsing the sidebar', () => {
    const panels = (visible: boolean) => (
      <TooltipProvider>
        <ConversationSidebarPanels visible={visible}>
          <div>Project tree</div>
        </ConversationSidebarPanels>
      </TooltipProvider>
    )
    const view = render(panels(true))
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'Question B' } })
    const scroll = view.container.querySelector('.overflow-y-auto') as HTMLElement
    scroll.scrollTop = 120
    fireEvent.scroll(scroll)
    context.sidebarMode = 'projects'
    view.rerender(panels(true))
    expect(screen.getByText('Project tree')).toBeTruthy()
    expect(view.container.querySelector('input')).toBe(search)
    view.rerender(panels(false))
    context.sidebarMode = 'conversations'
    view.rerender(panels(true))
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Question B')
    expect((view.container.querySelector('.overflow-y-auto') as HTMLElement).scrollTop).toBe(120)
  })

  it('restores search and scroll after the entire sidebar remounts for a workspace roundtrip', () => {
    let view = render(list())
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Question' } })
    const scroll = view.container.querySelector('.overflow-y-auto') as HTMLElement
    scroll.scrollTop = 160
    fireEvent.scroll(scroll)
    view.unmount()
    view = render(list())
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Question')
    expect((view.container.querySelector('.overflow-y-auto') as HTMLElement).scrollTop).toBe(160)
  })

  it('keeps host search and scroll separate when the selected owner changes', () => {
    const panels = () => (
      <TooltipProvider>
        <ConversationSidebarPanels visible>
          <div>Project tree</div>
        </ConversationSidebarPanels>
      </TooltipProvider>
    )
    const view = render(panels())
    const localView = context.historyView
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Question A' } })
    context.ownerKey = 'remote'
    context.historyView = { query: '', scrollTop: 0 }
    view.rerender(panels())
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('')
    context.ownerKey = 'local'
    context.historyView = localView
    view.rerender(panels())
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Question A')
  })
})
