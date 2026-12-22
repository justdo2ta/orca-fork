import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { AgentTeamDraft, TeamCatalog, TeamContext } from '../../../../shared/agent-team-types'
import { createTeamMember } from '../../../../shared/agent-team-draft'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { TeamMemberCard } from './TeamMemberCard'
import { TeamField, TeamSelect } from './TeamField'
import { TeamScopeEditor } from './TeamScopeEditor'
import { TeamRecommendation } from './TeamRecommendation'
import { teamText } from './team-copy'

export function TeamEditor({
  draft,
  catalog,
  target,
  context,
  onChange,
  initial = false,
  onReady
}: {
  draft: AgentTeamDraft
  catalog: TeamCatalog
  target: RuntimeClientTarget
  context: TeamContext | null
  onChange: (draft: AgentTeamDraft) => void
  initial?: boolean
  onReady?: () => void
}): React.JSX.Element {
  const [expanded, setExpanded] = useState(!initial)
  const reveal = () => {
    setExpanded(true)
    onReady?.()
  }
  const updateMember = (memberId: string, member: AgentTeamDraft['members'][number]) =>
    onChange({
      ...draft,
      members: draft.members.map((entry) => (entry.memberId === memberId ? member : entry))
    })
  const members = [...draft.members].sort(
    (a, b) => Number(b.kind === 'main') - Number(a.kind === 'main')
  )
  return (
    <div className="space-y-5">
      <TeamField
        label={teamText('name')}
        value={draft.name}
        onChange={(name) => onChange({ ...draft, name })}
        placeholder={teamText('defaultName')}
      />
      <TeamField
        label={teamText('purpose')}
        value={draft.purpose}
        onChange={(purpose) => onChange({ ...draft, purpose })}
        placeholder={teamText('defaultPurpose')}
        multiline
      />
      <TeamRecommendation
        target={target}
        context={context}
        draft={draft}
        providers={catalog.providers ?? []}
        initial={!expanded}
        onApply={(next) => {
          onChange(next)
          reveal()
        }}
      />
      {!expanded ? (
        <Button variant="outline" onClick={reveal}>
          {teamText('manual')}
        </Button>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <Badge variant="secondary">{teamText('aiTeam')}</Badge>
            <Button
              variant="outline"
              size="sm"
              disabled={draft.members.length >= 8}
              onClick={() => {
                const member = createTeamMember(
                  draft.members.length,
                  draft.members.find((entry) => entry.kind === 'main')?.provider ?? 'codex'
                )
                onChange({
                  ...draft,
                  members: [
                    ...draft.members,
                    { ...member, memberId: createNonSecureContextUuid(), kind: 'sub' }
                  ]
                })
              }}
            >
              {teamText('add')}
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {members.map((member) => (
              <div
                key={member.memberId}
                className={member.kind === 'main' ? 'sm:col-span-2' : 'min-w-0'}
              >
                <TeamMemberCard
                  member={member}
                  unavailable={
                    catalog.providers?.find(
                      (entry) => entry.provider === member.provider && !entry.available
                    )?.reason
                  }
                  onChange={(next) => updateMember(member.memberId, next)}
                  onMakeMain={() =>
                    onChange({
                      ...draft,
                      members: draft.members.map((entry) => ({
                        ...entry,
                        kind: entry.memberId === member.memberId ? 'main' : 'sub'
                      }))
                    })
                  }
                  onRemove={
                    member.kind === 'sub'
                      ? () =>
                          onChange({
                            ...draft,
                            members: draft.members.filter(
                              (entry) => entry.memberId !== member.memberId
                            )
                          })
                      : undefined
                  }
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{teamText('permissionHint')}</p>
          <TeamScopeEditor
            bindings={draft.bindings}
            catalog={catalog}
            onChange={(bindings) => onChange({ ...draft, bindings })}
          />
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">{teamText('details')}</summary>
            <TeamField
              label={teamText('aliases')}
              value={draft.aliases.join(', ')}
              onChange={(aliases) =>
                onChange({
                  ...draft,
                  aliases: aliases
                    .split(',')
                    .map((entry) => entry.trim())
                    .filter(Boolean)
                })
              }
            />
            <TeamField
              label={teamText('rules')}
              value={draft.rules}
              onChange={(rules) => onChange({ ...draft, rules })}
              multiline
            />
            <TeamSelect
              label={teamText('workflow')}
              value={draft.workflow.strategy}
              options={['parallel', 'sequential'].map((value) => ({
                value,
                label: teamText(value as 'parallel' | 'sequential')
              }))}
              onChange={(strategy) =>
                onChange({
                  ...draft,
                  workflow: { ...draft.workflow, strategy: strategy as 'parallel' | 'sequential' }
                })
              }
            />
            <TeamSelect
              label={teamText('maxParallel')}
              value={String(draft.workflow.maxParallel)}
              options={[1, 2, 3, 4].map((count) => ({
                value: String(count),
                label: String(count)
              }))}
              onChange={(count) =>
                onChange({ ...draft, workflow: { ...draft.workflow, maxParallel: Number(count) } })
              }
            />
          </details>
        </>
      )}
    </div>
  )
}
