import { createHash } from 'node:crypto'
import {
  AgentTeamDraftSchema,
  type AgentTeamDraft,
  type TeamProvider,
  type TeamRun
} from '../../shared/agent-team-types'

export function buildTeamRecommendationPrompt(
  draft: AgentTeamDraft,
  instruction?: string,
  availableProviders?: TeamProvider[]
): string {
  return [
    'AI 팀 구성 초안을 JSON 객체 하나로 추천하세요. 실제 프로젝트 작업은 시작하지 마세요.',
    '이름과 목적에 맞는 가상 이름, 직책, 업무 관점과 말투를 부여하세요. main 한 명은 팀장입니다.',
    '멤버는 실제 가능한 codex/claude/grok 제공자 중 선택합니다. 모델은 기본값 빈 문자열을 사용합니다.',
    availableProviders
      ? `이 환경에서 설치가 확인된 제공자: ${availableProviders.join(', ')}. 인증은 실행 때 별도로 확인됩니다.`
      : '',
    '실제 사람의 경력이나 실험 결과를 만들지 마세요. 사용자가 수정한 내용은 요청한 항목 외에는 유지하세요.',
    '아래 JSON 구조의 members, rules, workflow, aliases만 추천하고 name, purpose, bindings는 보존하세요.',
    JSON.stringify(draft),
    instruction ? `수정 요청: ${instruction}` : '각 역할이 중복되지 않도록 구성하세요.'
  ].join('\n\n')
}

export function getTeamRecommendation(run: TeamRun): {
  recommendationDraft?: AgentTeamDraft
  recommendationError?: string
} {
  const execution = run.executions.find((entry) => entry.phase === 'recommendation')
  if (!execution || execution.status !== 'completed' || !execution.output) {
    return {}
  }
  try {
    const text = execution.output
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    const candidate = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
    const parsed = AgentTeamDraftSchema.parse({
      ...candidate,
      schemaVersion: 3,
      name: run.team.name,
      purpose: run.team.purpose,
      bindings: run.team.bindings,
      members: Array.isArray(candidate.members)
        ? candidate.members.map((member: Record<string, unknown>, index: number) => ({
            ...member,
            memberId:
              typeof member.memberId === 'string' && member.memberId.trim()
                ? member.memberId
                : recommendedMemberId(run.id, execution.id, index)
          }))
        : candidate.members
    })
    return { recommendationDraft: parsed }
  } catch {
    return {
      recommendationError:
        '추천 결과를 읽지 못했습니다. 초안을 유지한 채 다시 추천하거나 직접 구성하세요.'
    }
  }
}

function recommendedMemberId(runId: string, executionId: string, index: number): string {
  // 같은 추천을 다시 조회해도 팀원 선택과 편집 대상은 유지한다.
  return `recommended-${createHash('sha256')
    .update(JSON.stringify([runId, executionId, index]))
    .digest('hex')}`
}
