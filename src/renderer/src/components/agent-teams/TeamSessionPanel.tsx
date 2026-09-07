import { useState } from 'react'
import type { AgentTeam } from '../../../../shared/agent-team-types'
import { Button } from '@/components/ui/button'
import { TeamRunCard } from './TeamRunCard'
import { TeamField, TeamSelect } from './TeamField'
import type { useTeamRuns } from './useTeamRuns'
import { teamText } from './team-copy'

export function TeamSessionPanel({
  teams,
  controller,
  initialTeamId,
  initialInput = '',
  afterOpenTerminal
}: {
  teams: AgentTeam[]
  controller: ReturnType<typeof useTeamRuns>
  initialTeamId?: string
  initialInput?: string
  afterOpenTerminal?: () => void
}): React.JSX.Element {
  const [teamId, setTeamId] = useState(initialTeamId ?? '')
  const [input, setInput] = useState(initialInput)
  return (
    <div className="space-y-4">
      {teams.length ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            void controller.start(input, teamId || undefined).then((sent) => {
              if (sent) {
                setInput('')
              }
            })
          }}
        >
          <TeamSelect
            label={teamText('selectTeam')}
            value={teamId}
            options={teams.map((team) => ({ value: team.id, label: team.name }))}
            onChange={setTeamId}
          />
          <TeamField label={teamText('request')} value={input} onChange={setInput} multiline />
          <Button type="submit" disabled={controller.busy || !input.trim()}>
            {teamText(controller.busy ? 'pending' : 'send')}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">{teamText('noTeams')}</p>
      )}
      {controller.error ? (
        <p role="alert" className="text-sm text-destructive">
          {controller.error}
        </p>
      ) : null}
      {controller.candidates.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {controller.candidates.map((team) => (
            <Button
              key={team.id}
              size="sm"
              variant="outline"
              disabled={controller.busy}
              onClick={() => {
                setTeamId(team.id)
                void controller.start(input || initialInput, team.id)
              }}
            >
              {team.name}
            </Button>
          ))}
        </div>
      ) : null}
      {!controller.runs.length ? (
        <p className="text-xs text-muted-foreground">{teamText('nothing')}</p>
      ) : null}
      {controller.runs.map((run) => (
        <TeamRunCard
          key={run.id}
          run={run}
          busy={controller.busy}
          onStop={() => void controller.stop(run.id)}
          onResume={() => void controller.resume(run.id)}
          onOpenTerminal={(handle) =>
            void controller.openTerminal(handle).then((opened) => {
              if (opened) {
                afterOpenTerminal?.()
              }
            })
          }
          onFollowup={(memberId, message) => controller.followup(run.id, memberId, message)}
        />
      ))}
    </div>
  )
}
