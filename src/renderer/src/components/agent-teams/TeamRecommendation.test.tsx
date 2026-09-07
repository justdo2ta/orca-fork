// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../../../shared/agent-team-draft'
import type { TeamRun } from '../../../../shared/agent-team-types'
const mocks = vi.hoisted(() => ({
  recommend: vi.fn(),
  show: vi.fn(),
  stop: vi.fn(),
  resume: vi.fn()
}))
vi.mock('@/runtime/agent-team-client', () => ({
  recommendAgentTeam: mocks.recommend,
  showAgentTeamRecommendation: mocks.show,
  stopAgentTeamRun: mocks.stop,
  resumeAgentTeamRun: mocks.resume
}))
vi.mock('./open-team-execution', () => ({ openTeamExecution: vi.fn() }))
import { TeamRecommendation } from './TeamRecommendation'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
describe('TeamRecommendation', () => {
  it('allows AI design before choosing a scope, and applies only after review', async () => {
    const draft = createAgentTeamDraft('QA team', 'Review the API', [])
    const proposal = createAgentTeamDraft('QA team', 'Review the API')
    proposal.members[0].persona.displayName = 'Recommended lead'
    const run = { id: 'recommendation', status: 'completed', executions: [] } as unknown as TeamRun
    mocks.recommend.mockResolvedValue(run)
    mocks.show.mockResolvedValue({ run, recommendationDraft: proposal })
    const apply = vi.fn()
    render(
      <TeamRecommendation
        target={{ kind: 'local' }}
        context={{ worktreeId: 'wt', sessionId: 'settings' }}
        draft={draft}
        providers={[{ provider: 'codex', available: true }]}
        onApply={apply}
        initial
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Recommend a team' }))
    await screen.findByText(/Recommended lead/)
    expect(mocks.recommend.mock.calls[0][1]).not.toHaveProperty('draft')
    expect(mocks.recommend.mock.calls[0][1].requestKey).toBeTruthy()
    expect(apply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Apply suggestion' }))
    expect(apply).toHaveBeenCalledWith({ ...proposal, bindings: [] })
  })
  it('retains a disconnected recommendation and explicitly resumes the same run', async () => {
    const draft = createAgentTeamDraft('Uncertain QA', 'Review API')
    const run = {
      id: 'uncertain-run',
      status: 'unverifiable',
      error: 'Disconnected',
      executions: []
    } as unknown as TeamRun
    mocks.recommend.mockResolvedValue(run)
    mocks.show.mockResolvedValue({ run })
    mocks.resume.mockResolvedValue(run)
    render(
      <TeamRecommendation
        target={{ kind: 'local' }}
        context={{ worktreeId: 'wt', sessionId: 'settings' }}
        draft={draft}
        providers={[{ provider: 'codex', available: true }]}
        onApply={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Recommend a team' }))
    await screen.findByRole('button', { name: 'Check status again' })
    expect(
      screen
        .getByRole('button', { name: 'The AI is designing your team…' })
        .hasAttribute('disabled')
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Check status again' }))
    await waitFor(() =>
      expect(mocks.resume).toHaveBeenCalledWith({ kind: 'local' }, 'uncertain-run')
    )
    expect(mocks.recommend).toHaveBeenCalledOnce()
  })
})
