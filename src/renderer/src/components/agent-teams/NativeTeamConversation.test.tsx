// @vitest-environment happy-dom
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../../../shared/agent-team-draft'
const mocks = vi.hoisted(() => ({ resolve: vi.fn(), start: vi.fn(), refresh: vi.fn() }))
vi.mock('@/runtime/agent-team-client', () => ({ resolveAgentTeam: mocks.resolve }))
vi.mock('@/hooks/useAgentTeams', () => ({
  agentTeamTargetKey: () => 'local',
  useAgentTeams: () => ({
    status: 'supported',
    catalog: { teams: [{ name: 'QA team', aliases: [] }] },
    refresh: mocks.refresh
  })
}))
vi.mock('./useTeamPaneTarget', () => ({
  useTeamPaneTarget: () => ({
    target: { kind: 'local' },
    context: { worktreeId: 'wt', sessionId: 'tab:leaf' }
  })
}))
vi.mock('./useTeamRuns', () => ({ useTeamRuns: () => ({ runs: [], start: mocks.start }) }))
vi.mock('./TeamSessionPanel', () => ({ TeamSessionPanel: () => null }))
import { NativeTeamConversation, type TeamInvoke } from './NativeTeamConversation'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
describe('NativeTeamConversation', () => {
  it('defers quoted or negative team mentions to the server and returns no-match to ordinary chat', async () => {
    mocks.resolve.mockResolvedValue({ resolution: 'no_match', candidates: [], team: null })
    let invoke: TeamInvoke | null = null
    render(
      <NativeTeamConversation
        tabId="tab"
        paneKey="tab:leaf"
        visible
        onRegister={(value) => {
          invoke = value
        }}
      />
    )
    await waitFor(() => expect(invoke).toBeTypeOf('function'))
    let handled: boolean | undefined
    await act(async () => {
      handled = await invoke!('QA team: do not run a review')
    })
    expect(handled).toBe(false)
    expect(mocks.start).not.toHaveBeenCalled()
  })
  it('starts a matched user request once and exposes the task panel', async () => {
    mocks.resolve.mockResolvedValue({
      resolution: 'matched',
      team: createAgentTeamDraft('QA team', 'Review'),
      candidates: []
    })
    mocks.start.mockResolvedValue(true)
    let invoke: TeamInvoke | null = null
    render(
      <NativeTeamConversation
        tabId="tab"
        paneKey="tab:leaf"
        visible
        onRegister={(value) => {
          invoke = value
        }}
      />
    )
    await act(async () => {
      expect(await invoke!('QA team: please review')).toBe(true)
    })
    expect(mocks.start).toHaveBeenCalledExactlyOnceWith('QA team: please review')
  })
})
