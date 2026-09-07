// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../../../shared/agent-team-draft'
import type { TeamRun } from '../../../../shared/agent-team-types'
import { TeamRunCard } from './TeamRunCard'

afterEach(cleanup)
function exampleRun(): TeamRun {
  const draft = createAgentTeamDraft('Backend QA', 'Review API')
  return {
    id: 'run',
    team: { ...draft, id: 'team', revision: 1, createdAt: '', updatedAt: '' },
    context: { worktreeId: 'workspace', sessionId: 'tab:leaf', projectId: 'project' },
    objective: 'Review API',
    status: 'completed',
    createdAt: '',
    updatedAt: '',
    requestKey: 'key',
    error: null,
    executions: [
      {
        id: 'work',
        memberId: draft.members[1].memberId,
        phase: 'work',
        status: 'completed',
        terminalHandle: 'terminal-one',
        startedAt: '',
        completedAt: '',
        output: 'Verified duplicate request behavior.',
        error: null,
        sourceMessageIds: ['message-1'],
        operationId: 'operation'
      }
    ]
  }
}
describe('TeamRunCard', () => {
  it('can stop remaining workers after a required member has failed', () => {
    const run = exampleRun()
    run.status = 'failed'
    run.executions[0].status = 'running'
    const stop = vi.fn()
    render(
      <TeamRunCard
        run={run}
        busy={false}
        onStop={stop}
        onResume={vi.fn()}
        onFollowup={vi.fn()}
        onOpenTerminal={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Request stop' }))
    expect(stop).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Ask this member' })).toBeNull()
  })
  it('attributes only actual member output and opens that exact execution', () => {
    const run = exampleRun()
    const open = vi.fn()
    render(
      <TeamRunCard
        run={run}
        busy={false}
        onStop={vi.fn()}
        onResume={vi.fn()}
        onFollowup={vi.fn()}
        onOpenTerminal={open}
      />
    )
    expect(screen.queryAllByText('Not participated')).toHaveLength(0)
    expect(screen.getAllByText(/Not participated/)).toHaveLength(2)
    expect(screen.getAllByText('Verified duplicate request behavior.')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Open member session' }))
    expect(open).toHaveBeenCalledWith('terminal-one')
  })
  it('preserves the member identity when asking a followup', () => {
    const run = exampleRun()
    const followup = vi.fn().mockResolvedValue(true)
    render(
      <TeamRunCard
        run={run}
        busy={false}
        onStop={vi.fn()}
        onResume={vi.fn()}
        onFollowup={followup}
        onOpenTerminal={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ask this member' }))
    fireEvent.change(screen.getByLabelText('김도현 · Ask this member'), {
      target: { value: 'Which test?' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(followup).toHaveBeenCalledWith(run.team.members[1].memberId, 'Which test?')
  })
})
