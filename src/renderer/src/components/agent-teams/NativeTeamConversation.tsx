import { useEffect, useRef, useState } from 'react'
import { Users } from 'lucide-react'
import { useAgentTeams } from '@/hooks/useAgentTeams'
import { Button } from '@/components/ui/button'
import { useTeamPaneTarget } from './useTeamPaneTarget'
import { useTeamRuns } from './useTeamRuns'
import { TeamSessionPanel } from './TeamSessionPanel'
import { teamText } from './team-copy'
import { resolveAgentTeam } from '@/runtime/agent-team-client'
import { agentTeamTargetKey } from '@/hooks/useAgentTeams'

export type TeamInvoke = (text: string) => boolean | Promise<boolean>

export function NativeTeamConversation({
  tabId,
  paneKey,
  visible,
  onRegister
}: {
  tabId: string
  paneKey: string
  visible: boolean
  onRegister: (invoke: TeamInvoke | null) => void
}): React.JSX.Element | null {
  const { target, context } = useTeamPaneTarget(tabId, paneKey)
  const teams = useAgentTeams(visible ? target : null, context)
  const scopeRef = useRef('')
  scopeRef.current = `${agentTeamTargetKey(target)}:${context?.worktreeId}:${context?.sessionId}`
  const [expanded, setExpanded] = useState(false)
  const [invocation, setInvocation] = useState('')
  const runs = useTeamRuns(target, context, visible && teams.status === 'supported')
  useEffect(() => {
    onRegister((text) => {
      if (!context || !target || teams.status !== 'supported') {
        return false
      }
      const request = text.trim()
      const known = teams.catalog.teams.some((team) =>
        [team.name, ...team.aliases].some(
          (name) => request.startsWith(name) || request.startsWith(`@${name}`)
        )
      )
      if (!known) {
        return false
      }
      const requestScope = scopeRef.current
      return resolveAgentTeam(target, { context, input: text })
        .then(async (resolution) => {
          if (scopeRef.current !== requestScope) {
            return true
          }
          if (resolution.resolution === 'no_match') {
            return false
          }
          setInvocation(text)
          setExpanded(true)
          await runs.start(text)
          return true
        })
        .catch(async () => {
          if (scopeRef.current !== requestScope) {
            return true
          }
          setInvocation(text)
          setExpanded(true)
          await runs.start(text)
          return true
        })
    })
    return () => onRegister(null)
  }, [context, onRegister, runs, target, teams.catalog.teams, teams.status])
  if (!context || teams.status !== 'supported') {
    return null
  }
  return (
    <div className="shrink-0 space-y-2 border-t border-border px-4 py-2">
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          if (!expanded) {
            void teams.refresh()
          }
          setExpanded(!expanded)
        }}
        aria-expanded={expanded}
      >
        <Users />
        {teamText('selectTeam')}
        {runs.runs.length ? ` · ${runs.runs.length}` : ''}
      </Button>
      {expanded ? (
        <div className="max-h-96 space-y-3 overflow-y-auto scrollbar-sleek">
          <TeamSessionPanel
            key={invocation}
            teams={teams.catalog.teams}
            controller={runs}
            initialInput={invocation}
          />
        </div>
      ) : null}
    </div>
  )
}
