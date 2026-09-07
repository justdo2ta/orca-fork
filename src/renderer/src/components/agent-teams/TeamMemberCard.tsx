import { useState } from 'react'
import { Crown, Pencil, UserRound } from 'lucide-react'
import type { TeamMember } from '../../../../shared/agent-team-types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { TeamField, TeamSelect } from './TeamField'
import { teamText } from './team-copy'

export function TeamMemberCard({
  member,
  onChange,
  onMakeMain,
  onRemove,
  unavailable
}: {
  member: TeamMember
  onChange: (member: TeamMember) => void
  onMakeMain: () => void
  onRemove?: () => void
  unavailable?: string
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const persona = member.persona
  const changePersona = (key: keyof TeamMember['persona'], value: string) =>
    onChange({ ...member, persona: { ...persona, [key]: value } })
  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-start gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
          aria-hidden="true"
        >
          {member.kind === 'main' ? <Crown className="size-5" /> : <UserRound className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-sm font-semibold">
            {persona.displayName} · {persona.title}
          </h4>
          <p className="text-xs text-muted-foreground">
            {member.provider} · {teamText(member.kind)}
          </p>
        </div>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => setEditing(!editing)}
          aria-expanded={editing}
        >
          <Pencil />
          {teamText('edit')}
        </Button>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{member.role}</p>
      <p className="text-xs text-muted-foreground">
        {persona.workStyle} {persona.tone}
      </p>
      {unavailable ? (
        <Badge variant="outline">
          {teamText('unconnected')} · {unavailable}
        </Badge>
      ) : null}
      {editing ? (
        <div className="space-y-3 border-t border-border pt-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <TeamField
              label={teamText('personName')}
              value={persona.displayName}
              onChange={(value) => changePersona('displayName', value)}
            />
            <TeamField
              label={teamText('jobTitle')}
              value={persona.title}
              onChange={(value) => changePersona('title', value)}
            />
          </div>
          <Button
            variant="outline"
            size="xs"
            onClick={() => {
              const names = ['서지윤', '김도현', '이서연', '박민지', '정시우', '한지호']
              const nextIndex = (Math.max(0, names.indexOf(persona.displayName)) + 1) % names.length
              changePersona('displayName', names[nextIndex])
            }}
          >
            {teamText('newName')}
          </Button>
          <TeamField
            label={teamText('role')}
            value={member.role}
            onChange={(role) => onChange({ ...member, role })}
            multiline
          />
          <TeamField
            label={teamText('tone')}
            value={persona.tone}
            onChange={(value) => changePersona('tone', value)}
          />
          <TeamField
            label={teamText('style')}
            value={persona.workStyle}
            onChange={(value) => changePersona('workStyle', value)}
          />
          <TeamSelect
            label={teamText('provider')}
            value={member.provider}
            options={['codex', 'claude', 'grok'].map((value) => ({ value, label: value }))}
            onChange={(provider) =>
              onChange({ ...member, provider: provider as TeamMember['provider'] })
            }
          />
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">
              {teamText('details')}
            </summary>
            <TeamField
              label={teamText('model')}
              value={member.model}
              onChange={(model) => onChange({ ...member, model })}
            />
            <TeamField
              label={teamText('instructions')}
              value={member.instructions}
              onChange={(instructions) => onChange({ ...member, instructions })}
              multiline
            />
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={member.required}
                onCheckedChange={(checked) => onChange({ ...member, required: checked === true })}
              />
              {teamText('required')}
            </label>
          </details>
          <div className="flex flex-wrap gap-2">
            {member.kind !== 'main' ? (
              <Button size="sm" variant="outline" onClick={onMakeMain}>
                {teamText('makeMain')}
              </Button>
            ) : null}
            {onRemove ? (
              <Button size="sm" variant="ghost" onClick={onRemove}>
                {teamText('remove')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  )
}
