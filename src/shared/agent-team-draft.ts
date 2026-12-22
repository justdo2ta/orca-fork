import { createNonSecureContextUuid } from './identifiers/non-secure-context-uuid'
import type { AgentTeamDraft, TeamBinding, TeamMember, TeamProvider } from './agent-team-types'

const PERSONAS = [
  {
    displayName: '서지윤',
    title: '팀장',
    workStyle: '우선순위와 근거를 중심으로 결과를 정리합니다.',
    tone: '차분하고 명확한 존댓말',
    avatarKey: 'circle'
  },
  {
    displayName: '김도현',
    title: '선임',
    workStyle: '구체적인 근거와 누락된 조건을 꼼꼼히 확인합니다.',
    tone: '구체적이고 간결한 존댓말',
    avatarKey: 'square'
  },
  {
    displayName: '이서연',
    title: '담당',
    workStyle: '사용자 관점에서 예외 상황을 찾아 질문합니다.',
    tone: '친절하고 이해하기 쉬운 존댓말',
    avatarKey: 'diamond'
  }
] as const

export function createTeamMember(index: number, provider: TeamProvider = 'codex'): TeamMember {
  const sample = PERSONAS[index % PERSONAS.length]
  return {
    memberId: createNonSecureContextUuid(),
    provider,
    model: '',
    kind: index === 0 ? 'main' : 'sub',
    role:
      index === 0
        ? '작업 범위 결정과 결과 종합'
        : index === 1
          ? '핵심 기능과 구현의 정확성 검토 및 근거 보고'
          : '예외 상황과 사용자 경험 검토 및 누락된 조건 보고',
    instructions: '',
    required: true,
    persona: { ...sample, ...(index > 2 ? { displayName: `팀원 ${index + 1}` } : {}) }
  }
}

export function createAgentTeamDraft(
  name: string,
  purpose: string,
  bindings: TeamBinding[] = [{ target: { kind: 'global' }, availability: 'allow' }]
): AgentTeamDraft {
  return {
    schemaVersion: 3,
    name,
    purpose,
    aliases: [],
    members: [createTeamMember(0), createTeamMember(1), createTeamMember(2)],
    rules:
      '근거를 함께 설명하고 확인하지 못한 내용은 구분하세요. 요청 범위를 벗어나는 작업은 수행하지 마세요.',
    workflow: { strategy: 'parallel', maxParallel: 2 },
    bindings
  }
}
