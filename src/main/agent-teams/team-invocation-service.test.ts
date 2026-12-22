import { describe, expect, it } from 'vitest'
import { createAgentTeamDraft } from '../../shared/agent-team-draft'
import type { AgentTeam } from '../../shared/agent-team-types'
import { resolveTeamInvocation } from './team-invocation-service'

function createTeam(id: string, name: string, aliases: string[] = []): AgentTeam {
  return {
    ...createAgentTeamDraft(name, '담당 범위 검수'),
    aliases,
    id,
    revision: 1,
    createdAt: '2026-09-07T01:00:00.000Z',
    updatedAt: '2026-09-07T01:00:00.000Z'
  }
}

const team = createTeam('backend', '백엔드 QA팀', ['QA', '검수팀'])

describe('resolveTeamInvocation', () => {
  it('resolves the saved team named in an ordinary project session request', () => {
    const backend = createTeam('qa-backend', 'QA 백엔드 팀')
    expect(resolveTeamInvocation([backend], 'QA 백엔드 팀에게 QA 진행해줘')).toMatchObject({
      resolution: 'matched',
      team: backend
    })
  })

  it.each([
    '백엔드 QA팀에게 검수 진행해',
    '@백엔드 QA팀 검토해줘',
    '검수팀에게 검수 진행해.',
    'QA: review this change',
    'QA: please carry out the team’s task.',
    'ＱＡ：check the API'
  ])('resolves an explicit team request: %s', (input) => {
    expect(resolveTeamInvocation([team], input)).toMatchObject({ resolution: 'matched', team })
  })

  it.each([
    '백엔드 QA팀',
    '백엔드 QA팀이 무엇인가요?',
    '백엔드 QA팀 검수 방법을 설명해줘',
    '백엔드 QA팀에게 검수 진행해 라고 입력하면 되나요?',
    '백엔드 QA팀워크를 검수해줘',
    '문서에 백엔드 QA팀에게 검수 진행해 라고 적어줘',
    '"백엔드 QA팀에게 검수 진행해"',
    '> 백엔드 QA팀에게 검수 진행해',
    '백엔드 QA팀에게 검수하지 마',
    'QA do not run',
    'QA: do not carry out the team’s task.',
    'QA: explain how to carry out the team’s task.',
    'QA: example: please carry out the team’s task.',
    'QA never review this'
  ])('does not invoke from a mention, quotation, or negative request: %s', (input) => {
    expect(resolveTeamInvocation([team], input)).toEqual({
      resolution: 'no_match',
      team: null,
      candidates: []
    })
  })

  it('asks the caller to choose between matching aliases', () => {
    const second = createTeam('frontend', '프론트 QA팀', ['QA'])
    expect(resolveTeamInvocation([team, second], 'QA 검토해줘')).toEqual({
      resolution: 'ambiguous',
      team: null,
      candidates: [team, second]
    })
  })

  it('runs the directly selected team without requiring magic words', () => {
    expect(resolveTeamInvocation([team], '결제 API의 중복 요청 처리', team.id)).toMatchObject({
      resolution: 'matched',
      team
    })
  })

  it('does not fall back to another team when the selected team is unavailable', () => {
    expect(resolveTeamInvocation([team], 'QA 검토해줘', 'unavailable')).toMatchObject({
      resolution: 'blocked',
      team: null,
      candidates: []
    })
  })
})
