// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationApi, ConversationSession } from '../../../../shared/conversation-types'
import { useAppStore } from '@/store'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { ConversationHome } from './ConversationHome'

vi.mock('@/store', async () => ({
  useAppStore: (await import('zustand')).create(() => ({
    settings: null,
    openSettingsPage: vi.fn(),
    openSettingsTarget: vi.fn()
  }))
}))
vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))
vi.mock('@/lib/agent-catalog/agent-catalog', () => ({ AgentIcon: () => null }))
vi.mock('@/components/comment-markdown/CommentMarkdown', () => ({
  default: ({ content }: { content: string }) => <div>{content}</div>
}))

const stored: ConversationSession = {
  id: 'chat',
  agentId: 'codex',
  target: { kind: 'general' },
  targetLabel: 'General',
  options: {},
  title: 'Question',
  revision: 0,
  status: 'idle',
  createdAt: 1,
  updatedAt: 1,
  messages: [],
  citations: []
}

function client(): ConversationApi {
  return {
    capabilities: vi
      .fn()
      .mockResolvedValue([{ id: 'codex', label: 'Codex', supported: true, models: [] }]),
    projects: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockResolvedValue([]),
    get: vi.fn().mockResolvedValue(stored),
    create: vi.fn().mockResolvedValue(stored),
    send: vi
      .fn()
      .mockResolvedValue({ ...stored, status: 'working', revision: 1, activeTurnId: 'turn' }),
    stop: vi.fn().mockResolvedValue(stored)
  }
}

const codexSettings = { ...getDefaultSettings('/home/user'), defaultTuiAgent: 'codex' as const }

beforeEach(() => {
  useAppStore.setState({ settings: codexSettings })
  HTMLElement.prototype.scrollIntoView = vi.fn()
})
afterEach(cleanup)

describe('home question composer', () => {
  it('selects the configured default after settings finish loading', async () => {
    useAppStore.setState({ settings: null })
    const api = client()
    await act(async () => {
      render(<ConversationHome api={api} />)
    })
    expect(screen.getByText('Select agent')).toBeTruthy()
    act(() => useAppStore.setState({ settings: codexSettings }))
    expect(screen.getByText('Codex')).toBeTruthy()
  })

  it('allows a projectless question and does not send Enter during Korean composition', async () => {
    const api = client()
    await act(async () => {
      render(<ConversationHome api={api} />)
    })
    const input = screen.getByRole('textbox', { name: 'Question' })
    fireEvent.change(input, { target: { value: '일반 질문' } })
    fireEvent.compositionStart(input)
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })
    expect(api.create).not.toHaveBeenCalled()
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
    expect(api.create).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(api.create).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })
    })
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ target: { kind: 'general' }, agentId: 'codex', options: {} })
    )
    expect(api.projects).not.toHaveBeenCalled()
    expect(api.send).toHaveBeenCalledWith(expect.objectContaining({ text: '일반 질문' }))
  })

  it('shows unsupported agent reason and keeps sending disabled', async () => {
    const api = client()
    vi.mocked(api.capabilities).mockResolvedValue([
      {
        id: 'codex',
        label: 'Codex',
        supported: false,
        reason: 'Executable is unavailable',
        models: []
      }
    ])
    await act(async () => {
      render(<ConversationHome api={api} />)
    })
    fireEvent.change(screen.getByRole('textbox', { name: 'Question' }), {
      target: { value: 'hello' }
    })
    expect(screen.getByText('Executable is unavailable')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Question' }), { key: 'Enter' })
    expect(api.create).not.toHaveBeenCalled()
  })
})
