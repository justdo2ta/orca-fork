import type {
  AgentTeam,
  AgentTeamDraft,
  TeamRun,
  TeamProvider
} from '../../../../shared/agent-team-types'

export type TeamEditorSession = {
  draft: AgentTeamDraft | null
  selected: AgentTeam | null
  ready: boolean
  saved: AgentTeam | null
  useTeam: AgentTeam | null
  sessionId: string
}
export type TeamRecommendationSession = {
  provider: TeamProvider
  instruction: string
  runId: string | null
  lastRun: TeamRun | null
  paused: boolean
  busy: boolean
  error: string | null
  proposal: AgentTeamDraft | null
  pendingRequest: { input: string; key: string } | null
}
const editors = new Map<string, TeamEditorSession>()
const recommendations = new Map<string, TeamRecommendationSession>()

export const readTeamEditorSession = (key: string): TeamEditorSession | undefined =>
  editors.get(key)
export const readTeamRecommendationSession = (key: string): TeamRecommendationSession | undefined =>
  recommendations.get(key)
export function saveTeamEditorSession(key: string, value: TeamEditorSession): void {
  if (editors.size > 30) {
    editors.delete(editors.keys().next().value!)
  }
  editors.set(key, value)
}
export function saveTeamRecommendationSession(key: string, value: TeamRecommendationSession): void {
  if (recommendations.size > 30) {
    recommendations.delete(recommendations.keys().next().value!)
  }
  recommendations.set(key, value)
}
