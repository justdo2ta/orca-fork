import { useState } from 'react'
import type { TeamBinding, TeamCatalog } from '../../../../shared/agent-team-types'
import { Checkbox } from '@/components/ui/checkbox'
import { TeamSelect } from './TeamField'
import { teamText } from './team-copy'

export function TeamScopeEditor({
  bindings,
  catalog,
  onChange
}: {
  bindings: TeamBinding[]
  catalog: TeamCatalog
  onChange: (bindings: TeamBinding[]) => void
}): React.JSX.Element {
  const allowed = bindings.filter((binding) => binding.availability === 'allow')
  const [kind, setKind] = useState(allowed[0]?.target.kind ?? 'project')
  const toggle = (
    target: TeamBinding['target'],
    checked: boolean,
    availability: TeamBinding['availability'] = 'allow'
  ) => {
    const key = JSON.stringify(target)
    const remaining = bindings.filter((binding) => JSON.stringify(binding.target) !== key)
    onChange(checked ? [...remaining, { target, availability }] : remaining)
  }
  const has = (
    target: TeamBinding['target'],
    availability: TeamBinding['availability'] = 'allow'
  ) =>
    bindings.some(
      (binding) =>
        binding.availability === availability &&
        JSON.stringify(binding.target) === JSON.stringify(target)
    )
  return (
    <section className="space-y-3">
      <TeamSelect
        label={teamText('scope')}
        value={kind}
        options={[
          { value: 'global', label: teamText('all') },
          { value: 'project', label: teamText('projects') },
          { value: 'session', label: teamText('sessions') }
        ]}
        onChange={(next) => {
          setKind(next as typeof kind)
          if (next === 'global') {
            onChange([{ target: { kind: 'global' }, availability: 'allow' }])
          } else if (next === 'project') {
            onChange(
              catalog.projects[0]
                ? [
                    {
                      target: { kind: 'project', projectId: catalog.projects[0].projectId },
                      availability: 'allow'
                    }
                  ]
                : []
            )
          } else {
            onChange(
              catalog.sessions[0]
                ? [
                    {
                      target: {
                        kind: 'session',
                        worktreeId: catalog.sessions[0].worktreeId,
                        sessionId: catalog.sessions[0].sessionId
                      },
                      availability: 'allow'
                    }
                  ]
                : []
            )
          }
        }}
      />
      <p className="text-xs text-muted-foreground">{teamText('scopeHelp')}</p>
      {kind === 'project' ? (
        <div className="space-y-2">
          {catalog.projects.map((project) => {
            const target = { kind: 'project' as const, projectId: project.projectId }
            return (
              <label key={project.projectId} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={has(target)}
                  onCheckedChange={(checked) => toggle(target, checked === true)}
                />
                {project.name}
              </label>
            )
          })}
          {!allowed.length ? (
            <p className="text-xs text-destructive">{teamText('selectProject')}</p>
          ) : null}
        </div>
      ) : null}
      {kind === 'session' ? (
        <div className="space-y-2">
          {catalog.sessions.map((session) => {
            const target = {
              kind: 'session' as const,
              worktreeId: session.worktreeId,
              sessionId: session.sessionId
            }
            return (
              <label
                key={`${session.worktreeId}:${session.sessionId}`}
                className="flex items-center gap-2 text-sm"
              >
                <Checkbox
                  checked={has(target)}
                  onCheckedChange={(checked) => toggle(target, checked === true)}
                />
                {session.title}
              </label>
            )
          })}
          {!catalog.sessions.length ? (
            <p className="text-xs text-muted-foreground">{teamText('emptySessions')}</p>
          ) : null}
        </div>
      ) : null}
      {kind !== 'session' && catalog.sessions.length ? (
        <details className="space-y-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            {teamText('sessionExclude')}
          </summary>
          {catalog.sessions.map((session) => {
            const target = {
              kind: 'session' as const,
              worktreeId: session.worktreeId,
              sessionId: session.sessionId
            }
            return (
              <label
                key={`${session.worktreeId}:${session.sessionId}`}
                className="flex items-center gap-2 text-sm"
              >
                <Checkbox
                  checked={has(target, 'deny')}
                  onCheckedChange={(checked) => toggle(target, checked === true, 'deny')}
                />
                {session.title}
              </label>
            )
          })}
        </details>
      ) : null}
    </section>
  )
}
