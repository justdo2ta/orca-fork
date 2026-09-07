import type { AgentTeam, TeamResolution } from '../../shared/agent-team-types'

export function resolveTeamInvocation(
  teams: AgentTeam[],
  input: string,
  teamId?: string
): TeamResolution {
  if (teamId) {
    const team = teams.find((entry) => entry.id === teamId) ?? null
    return {
      resolution: team ? 'matched' : 'blocked',
      team,
      candidates: team ? [team] : [],
      ...(!team ? { reason: '이 세션에서 사용할 수 없는 팀입니다.' } : {})
    }
  }
  const text = input.trim().normalize('NFKC')
  // 인용·부정 요청과 설명 문장을 호출로 해석하지 않는다.
  if (
    /^[>"'`“‘]|```|하지\s*마|실행\s*(금지|안)|호출\s*(금지|안)|\b(don't|do not|never)\b/i.test(text)
  ) {
    return { resolution: 'no_match', team: null, candidates: [] }
  }
  if (
    /(?:방법|사용법|예문|예시).{0,40}(?:설명|알려|무엇|어떻게)|(?:라고|라는|이라는).{0,60}(?:입력|말|요청|하면|해도)|\b(?:how to|example|explain how)\b/i.test(
      text
    )
  ) {
    return { resolution: 'no_match', team: null, candidates: [] }
  }
  const candidates = teams.filter((team) =>
    [team.name, ...team.aliases].some((name) => {
      const normalized = name.normalize('NFKC')
      const prefix = text.startsWith(`@${normalized}`) ? `@${normalized}` : normalized
      if (!text.startsWith(prefix)) {
        return false
      }
      const rest = text.slice(prefix.length)
      return (
        /^(?:에게|한테|으로|\s|[,，:：])/.test(rest) &&
        /(?:해\s*줘|해주세요|해\s*$|진행|검수|검토|실행|부탁|review|run|check|\bcarry\s+out\b)/i.test(
          rest
        )
      )
    })
  )
  return {
    resolution:
      candidates.length === 1 ? 'matched' : candidates.length > 1 ? 'ambiguous' : 'no_match',
    team: candidates.length === 1 ? candidates[0] : null,
    candidates
  }
}
