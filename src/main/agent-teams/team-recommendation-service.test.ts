import { describe, expect, it } from 'vitest'
import { createAgentTeamDraft } from '../../shared/agent-team-draft'
import type { TeamRun } from '../../shared/agent-team-types'
import { getTeamRecommendation } from './team-recommendation-service'

function createRecommendationRun(output: string): TeamRun {
  const draft = createAgentTeamDraft('백엔드 QA팀', 'API 검수', [
    { target: { kind: 'project', projectId: 'project-a' }, availability: 'allow' }
  ])
  return {
    id: 'recommendation-run-a',
    team: {
      ...draft,
      id: 'team-a',
      revision: 1,
      createdAt: '2026-09-07T01:00:00.000Z',
      updatedAt: '2026-09-07T01:00:00.000Z'
    },
    context: { worktreeId: 'workspace-a', sessionId: 'settings', projectId: 'project-a' },
    objective: draft.purpose,
    status: 'completed',
    executions: [
      {
        id: 'recommendation-execution-a',
        memberId: draft.members[0]!.memberId,
        phase: 'recommendation',
        status: 'completed',
        terminalHandle: 'terminal-a',
        startedAt: '2026-09-07T01:00:00.000Z',
        completedAt: '2026-09-07T01:01:00.000Z',
        output,
        error: null,
        sourceMessageIds: ['message-a'],
        operationId: 'operation-a'
      }
    ],
    createdAt: '2026-09-07T01:00:00.000Z',
    updatedAt: '2026-09-07T01:01:00.000Z',
    requestKey: 'request-a',
    error: null
  }
}

describe('getTeamRecommendation', () => {
  it('fills missing IDs consistently across repeated reads and restored runs', () => {
    const draft = createAgentTeamDraft('추천 QA팀', '검수')
    const run = createRecommendationRun(
      JSON.stringify({
        ...draft,
        members: draft.members.map((member, index) => ({
          ...member,
          memberId: index === 0 ? member.memberId : index === 1 ? undefined : ' '
        }))
      })
    )

    const first = getTeamRecommendation(run).recommendationDraft!
    const restored = JSON.parse(JSON.stringify(run)) as TeamRun
    expect(getTeamRecommendation(run).recommendationDraft).toEqual(first)
    expect(getTeamRecommendation(restored).recommendationDraft).toEqual(first)
    expect(first.members[0]!.memberId).toBe(draft.members[0]!.memberId)
    expect(first.members.every((member) => member.memberId.trim().length > 0)).toBe(true)
    expect(new Set(first.members.map((member) => member.memberId)).size).toBe(3)
  })

  it('does not share generated member identities between different recommendations', () => {
    const draft = createAgentTeamDraft('추천 QA팀', '검수')
    const run = createRecommendationRun(
      JSON.stringify({
        ...draft,
        members: draft.members.map((member) => ({ ...member, memberId: undefined }))
      })
    )
    const original = getTeamRecommendation(run).recommendationDraft!.members[0]!.memberId
    expect(
      getTeamRecommendation({ ...run, id: 'another-run' }).recommendationDraft!.members[0]!.memberId
    ).not.toBe(original)
    const otherExecution = structuredClone(run)
    otherExecution.executions[0]!.id = 'another-execution'
    expect(
      getTeamRecommendation(otherExecution).recommendationDraft!.members[0]!.memberId
    ).not.toBe(original)
  })

  it('preserves the requested name, purpose, and scope in a fenced JSON recommendation', () => {
    const generated = createAgentTeamDraft('AI가 바꾼 팀 이름', '다른 목적')
    const run = createRecommendationRun(`\`\`\`json\n${JSON.stringify(generated)}\n\`\`\``)
    const recommendation = getTeamRecommendation(run).recommendationDraft!

    expect(recommendation).toMatchObject({
      name: run.team.name,
      purpose: run.team.purpose,
      bindings: run.team.bindings,
      members: generated.members
    })
  })

  it.each(['not JSON', '{"members": []}', '{"members": [null]}'])(
    'returns a recoverable error for malformed recommendation: %s',
    (output) => {
      expect(getTeamRecommendation(createRecommendationRun(output))).toEqual({
        recommendationError: expect.any(String)
      })
    }
  )

  it('does not publish an incomplete recommendation', () => {
    const draft = createAgentTeamDraft('QA팀', '검수')
    const run = createRecommendationRun(JSON.stringify(draft))
    run.executions[0]!.status = 'running'
    expect(getTeamRecommendation(run)).toEqual({})
  })
})
