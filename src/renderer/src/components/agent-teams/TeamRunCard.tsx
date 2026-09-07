import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { TeamRun } from '../../../../shared/agent-team-types'
import { TeamField } from './TeamField'
import { teamText } from './team-copy'

export function TeamRunCard({
  run,
  busy,
  onStop,
  onFollowup,
  onResume,
  onOpenTerminal
}: {
  run: TeamRun
  busy: boolean
  onStop: () => void
  onResume: () => void
  onOpenTerminal: (handle: string) => void
  onFollowup: (memberId: string, input: string) => Promise<boolean>
}): React.JSX.Element {
  const [recipient, setRecipient] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const summary = run.executions
    .toReversed()
    .find((entry) => entry.phase === 'summary' && entry.output)
  const members = [...run.team.members].sort(
    (a, b) => Number(b.kind === 'main') - Number(a.kind === 'main')
  )
  return (
    <article
      className="space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground"
      data-team-run-id={run.id}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{run.team.name}</h3>
        <Badge variant="secondary">{teamText(run.status)}</Badge>
      </header>
      <p className="whitespace-pre-wrap break-words text-sm">{run.objective}</p>
      {summary ? (
        <section className="space-y-2 rounded-md bg-muted p-3">
          <h4 className="text-xs font-semibold">{teamText('summary')}</h4>
          <p className="whitespace-pre-wrap break-words text-sm">{summary.output}</p>
        </section>
      ) : null}
      {members.map((member) => {
        const executions = run.executions.filter(
          (entry) => entry.memberId === member.memberId && entry.phase !== 'summary'
        )
        const latest = executions.at(-1)
        return (
          <section key={member.memberId} className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-medium">
                {member.persona.displayName} · {member.persona.title}
              </h4>
              <span className="text-xs text-muted-foreground">
                {member.provider} · {latest ? teamText(latest.status) : teamText('notParticipated')}
              </span>
            </div>
            {latest?.output ? (
              <p className="whitespace-pre-wrap break-words text-sm">
                {latest.output.length > 320 ? `${latest.output.slice(0, 320)}…` : latest.output}
              </p>
            ) : null}
            {latest?.terminalHandle ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => onOpenTerminal(latest.terminalHandle!)}
              >
                {teamText('openTerminal')}
              </Button>
            ) : null}
            {executions.map((entry) => (
              <div key={entry.id}>
                {entry.output ? (
                  <details open={entry.phase === 'followup'} className="space-y-2">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      {teamText('evidence')}
                      {entry.phase === 'followup' ? ` · ${teamText('followup')}` : ''}
                    </summary>
                    <p className="whitespace-pre-wrap break-words text-sm">{entry.output}</p>
                  </details>
                ) : null}
                {entry.error ? <p className="text-xs text-destructive">{entry.error}</p> : null}
              </div>
            ))}
            {latest?.status === 'completed' && run.status === 'completed' ? (
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => setRecipient(member.memberId)}
              >
                {teamText('followup')}
              </Button>
            ) : null}
            {recipient === member.memberId ? (
              <div className="space-y-2">
                <TeamField
                  label={`${member.persona.displayName} · ${teamText('followup')}`}
                  value={question}
                  onChange={setQuestion}
                  multiline
                />
                <Button
                  size="sm"
                  disabled={busy || !question.trim()}
                  onClick={() =>
                    void onFollowup(member.memberId, question).then((sent) => {
                      if (sent) {
                        setQuestion('')
                        setRecipient(null)
                      }
                    })
                  }
                >
                  {teamText('send')}
                </Button>
              </div>
            ) : null}
          </section>
        )
      })}
      {run.error ? <p className="text-xs text-destructive">{run.error}</p> : null}
      {run.executions.some((entry) =>
        ['running', 'queued', 'unverifiable'].includes(entry.status)
      ) ? (
        <Button size="sm" variant="outline" disabled={busy || run.stopRequested} onClick={onStop}>
          {teamText('stop')}
        </Button>
      ) : null}
      {['unverifiable', 'running', 'queued'].includes(run.status) ? (
        <Button size="sm" variant="outline" disabled={busy || run.stopRequested} onClick={onResume}>
          {teamText('checkStatus')}
        </Button>
      ) : null}
    </article>
  )
}
