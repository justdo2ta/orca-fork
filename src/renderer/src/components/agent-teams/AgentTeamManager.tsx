import { useEffect, useState } from 'react'
import { ArrowLeft, Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useOrchestrationPlaybookRuntimeTarget } from '@/hooks/useOrchestrationPlaybookRuntimeTarget'
import { useAgentTeams, agentTeamTargetKey, AGENT_TEAMS_CHANGED_EVENT } from '@/hooks/useAgentTeams'
import { readTeamEditorSession, saveTeamEditorSession } from './team-editor-session-cache'
import {
  AgentTeamDraftSchema,
  type AgentTeam,
  type AgentTeamDraft,
  type TeamContext
} from '../../../../shared/agent-team-types'
import { createAgentTeamDraft } from '../../../../shared/agent-team-draft'
import { deleteAgentTeam } from '@/runtime/agent-team-client'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { TeamSelect } from './TeamField'
import { TeamEditor } from './TeamEditor'
import { TeamSessionPanel } from './TeamSessionPanel'
import { useTeamRuns } from './useTeamRuns'
import { teamText } from './team-copy'

export function AgentTeamManager(): React.JSX.Element {
  const host = useOrchestrationPlaybookRuntimeTarget()
  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <div className="space-y-1">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Users className="size-4" />
          {teamText('title')}
        </h3>
        <p className="text-sm text-muted-foreground">{teamText('intro')}</p>
      </div>
      <TeamSelect
        label={teamText('host')}
        value={host.selectedKey}
        options={host.options.map((option) => ({
          value: option.key,
          label: option.name ?? teamText('thisDevice')
        }))}
        onChange={host.setSelectedKey}
      />
      <p className="text-xs text-muted-foreground">{teamText('hostHelp')}</p>
      <TeamManagerContent key={host.selectedKey} target={host.target} />
    </section>
  )
}

function TeamManagerContent({
  target
}: {
  target: ReturnType<typeof useOrchestrationPlaybookRuntimeTarget>['target']
}): React.JSX.Element {
  const cacheKey = agentTeamTargetKey(target)
  const cached = readTeamEditorSession(cacheKey)
  const controller = useAgentTeams(target)
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const [draft, setDraft] = useState<AgentTeamDraft | null>(cached?.draft ?? null)
  const [selected, setSelected] = useState<AgentTeam | null>(cached?.selected ?? null)
  const [ready, setReady] = useState(cached?.ready ?? false)
  const [saved, setSaved] = useState<AgentTeam | null>(cached?.saved ?? null)
  const [useTeam, setUseTeam] = useState<AgentTeam | null>(cached?.useTeam ?? null)
  const [sessionId, setSessionId] = useState(cached?.sessionId ?? '')
  const [confirm, setConfirm] = useState<'discard' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    saveTeamEditorSession(cacheKey, { draft, selected, ready, saved, useTeam, sessionId })
  }, [cacheKey, draft, selected, ready, saved, useTeam, sessionId])
  const sessions = controller.catalog.sessions
  const session =
    sessions.find((entry) => entry.sessionId === sessionId) ??
    sessions.find((entry) => entry.worktreeId === activeWorktreeId) ??
    null
  const context: TeamContext | null = session
    ? { sessionId: session.sessionId, worktreeId: session.worktreeId }
    : null
  const runs = useTeamRuns(target, context, Boolean(useTeam && controller.status === 'supported'))
  const valid = draft ? AgentTeamDraftSchema.safeParse(draft) : null
  const createDraft = (...args: Parameters<typeof createAgentTeamDraft>) => {
    const next = createAgentTeamDraft(...args)
    const provider = controller.catalog.providers.find((entry) => entry.available)?.provider
    return provider
      ? { ...next, members: next.members.map((member) => ({ ...member, provider })) }
      : next
  }
  const dirty =
    draft &&
    JSON.stringify(AgentTeamDraftSchema.safeParse(selected).data) !==
      JSON.stringify(valid?.success ? valid.data : draft)
  const close = () => {
    setDraft(null)
    setSelected(null)
    setSaved(null)
    setUseTeam(null)
    setError(null)
  }
  const save = async () => {
    if (!valid?.success) {
      return
    }
    try {
      const team = await controller.save({
        ...(selected ? { id: selected.id } : {}),
        expectedRevision: selected?.revision ?? 0,
        draft: valid.data
      })
      setSelected(team)
      setDraft(team)
      setSaved(team)
      toast.success(teamText('saved'))
    } catch {
      /* 입력을 보존하고 컨트롤러 오류를 표시한다. */
    }
  }
  if (controller.status === 'loading') {
    return <p className="text-sm text-muted-foreground">{teamText('loading')}</p>
  }
  if (controller.status !== 'supported' || !target) {
    return (
      <div className="space-y-2">
        <p role="status" className="text-sm text-muted-foreground">
          {controller.error ?? teamText('unavailable')}
        </p>
        <Button size="sm" variant="outline" onClick={() => void controller.refresh()}>
          {teamText('retry')}
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      {draft || useTeam ? (
        <Button size="sm" variant="ghost" onClick={() => (dirty ? setConfirm('discard') : close())}>
          <ArrowLeft />
          {teamText('back')}
        </Button>
      ) : (
        <Button
          size="sm"
          onClick={() => {
            const projectId = session?.projectId
            setDraft(
              createDraft(
                '',
                '',
                projectId ? [{ target: { kind: 'project', projectId }, availability: 'allow' }] : []
              )
            )
            setSelected(null)
            setReady(false)
            setSaved(null)
          }}
        >
          <Plus />
          {teamText('create')}
        </Button>
      )}
      {useTeam ? (
        <div className="space-y-3">
          <TeamSelect
            label={teamText('session')}
            value={session?.sessionId ?? ''}
            options={sessions.map((entry) => ({ value: entry.sessionId, label: entry.title }))}
            onChange={setSessionId}
          />
          {context ? (
            <TeamSessionPanel
              key={`${session?.sessionId}:${useTeam.id}`}
              teams={controller.catalog.teams}
              controller={runs}
              initialTeamId={useTeam.id}
              initialInput={useTeam.purpose}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{teamText('emptySessions')}</p>
          )}
        </div>
      ) : draft ? (
        <>
          <TeamEditor
            key={selected?.id ?? 'new'}
            draft={draft}
            catalog={controller.catalog}
            target={target}
            context={
              context ??
              (activeWorktreeId ? { worktreeId: activeWorktreeId, sessionId: 'settings' } : null)
            }
            onChange={(next) => {
              setDraft(next)
              setSaved(null)
            }}
            initial={!selected && !ready}
            onReady={() => setReady(true)}
          />
          {ready && valid && !valid.success ? (
            <p role="alert" className="text-xs text-destructive">
              {valid.error.issues[0]?.message}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={controller.busy || (!ready && !selected) || !valid?.success || !dirty}
              onClick={() => void save()}
            >
              {teamText('save')}
            </Button>
            {selected ? (
              <Button
                variant="ghost"
                disabled={controller.busy}
                onClick={() => setConfirm('delete')}
              >
                {teamText('delete')}
              </Button>
            ) : null}
          </div>
          {saved ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-sm">{teamText('invocation', { name: saved.name })}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setUseTeam(saved)}>{teamText('use')}</Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(teamText('invocation', { name: saved.name }))
                      .then(() => toast.success(teamText('copied')))
                      .catch((cause: unknown) => setError(String(cause)))
                  }
                >
                  {teamText('copy')}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="space-y-3">
          {controller.catalog.teams.length ? (
            controller.catalog.teams.map((team) => (
              <article key={team.id} className="space-y-2 rounded-lg border border-border p-3">
                <h4 className="text-sm font-semibold">{team.name}</h4>
                <p className="text-xs text-muted-foreground">{team.purpose}</p>
                <p className="text-xs">
                  {team.members
                    .map((member) => `${member.persona.displayName} · ${member.persona.title}`)
                    .join(' / ')}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => setUseTeam(team)}>
                    {teamText('use')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelected(team)
                      setDraft(structuredClone(team))
                      setReady(true)
                    }}
                  >
                    {teamText('edit')}
                  </Button>
                </div>
              </article>
            ))
          ) : (
            <Button
              variant="outline"
              className="h-auto w-full flex-col items-start gap-1 p-4 text-left"
              onClick={() => {
                setDraft(
                  createDraft(
                    teamText('defaultName'),
                    teamText('defaultPurpose'),
                    session?.projectId
                      ? [
                          {
                            target: { kind: 'project', projectId: session.projectId },
                            availability: 'allow'
                          }
                        ]
                      : []
                  )
                )
                setReady(false)
              }}
            >
              <span className="text-sm font-medium">{teamText('defaultName')}</span>
              <span className="whitespace-normal text-xs text-muted-foreground">
                {teamText('defaultPurpose')}
              </span>
            </Button>
          )}
        </div>
      )}
      {error || controller.error ? (
        <p role="alert" className="text-sm text-destructive">
          {error ?? controller.error}
        </p>
      ) : null}
      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{teamText(confirm === 'delete' ? 'delete' : 'discard')}</DialogTitle>
            <DialogDescription>
              {teamText(confirm === 'delete' ? 'deleteConfirm' : 'discard')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              {teamText('cancel')}
            </Button>
            <Button
              onClick={() => {
                if (confirm === 'delete' && selected) {
                  void deleteAgentTeam(target, selected)
                    .then(() => {
                      close()
                      window.dispatchEvent(new Event(AGENT_TEAMS_CHANGED_EVENT))
                      void controller.refresh()
                    })
                    .catch((cause: unknown) => setError(String(cause)))
                } else {
                  close()
                }
                setConfirm(null)
              }}
            >
              {teamText(confirm === 'delete' ? 'delete' : 'confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
