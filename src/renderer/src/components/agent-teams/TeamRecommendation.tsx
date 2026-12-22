import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { useEffect, useRef, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import {
  AgentTeamDraftSchema,
  type AgentTeamDraft,
  type TeamContext,
  type TeamProvider,
  type TeamRun
} from '../../../../shared/agent-team-types'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  recommendAgentTeam,
  showAgentTeamRecommendation,
  stopAgentTeamRun,
  resumeAgentTeamRun
} from '@/runtime/agent-team-client'
import { Button } from '@/components/ui/button'
import { TeamField, TeamSelect } from './TeamField'
import { teamText } from './team-copy'
import { openTeamExecution } from './open-team-execution'
import { agentTeamTargetKey } from '@/hooks/useAgentTeams'
import {
  readTeamRecommendationSession,
  saveTeamRecommendationSession
} from './team-editor-session-cache'

export function TeamRecommendation({
  target,
  context,
  draft,
  providers,
  onApply,
  initial = false
}: {
  target: RuntimeClientTarget
  context: TeamContext | null
  draft: AgentTeamDraft
  providers: { provider: TeamProvider; available: boolean }[]
  onApply: (draft: AgentTeamDraft) => void
  initial?: boolean
}): React.JSX.Element {
  const cacheKey = `${agentTeamTargetKey(target)}:${draft.members[0]?.memberId}`
  const cached = readTeamRecommendationSession(cacheKey)
  const [provider, setProvider] = useState<TeamProvider>(
    cached?.provider ?? providers.find((entry) => entry.available)?.provider ?? 'codex'
  )
  const [instruction, setInstruction] = useState(cached?.instruction ?? '')
  const [runId, setRunId] = useState<string | null>(cached?.runId ?? null)
  const [lastRun, setLastRun] = useState<TeamRun | null>(cached?.lastRun ?? null)
  const [paused, setPaused] = useState(cached?.paused ?? false)
  const [busy, setBusy] = useState(Boolean(cached?.busy && cached.runId))
  const [error, setError] = useState<string | null>(cached?.error ?? null)
  const [proposal, setProposal] = useState<AgentTeamDraft | null>(cached?.proposal ?? null)
  const sequence = useRef(0)
  const pendingRequest = useRef<{ input: string; key: string } | null>(
    cached?.pendingRequest ?? null
  )
  useEffect(() => {
    saveTeamRecommendationSession(cacheKey, {
      provider,
      instruction,
      runId,
      lastRun,
      paused,
      busy,
      error,
      proposal,
      pendingRequest: pendingRequest.current
    })
  }, [cacheKey, provider, instruction, runId, lastRun, paused, busy, error, proposal])
  useEffect(() => {
    if (!runId || paused) {
      return
    }
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const result = await showAgentTeamRecommendation(target, runId)
        if (disposed) {
          return
        }
        setLastRun(result.run)
        if (result.recommendationDraft) {
          setProposal({ ...result.recommendationDraft, bindings: draft.bindings })
          setRunId(null)
          setBusy(false)
        } else if (result.run.status === 'unverifiable') {
          setError(result.run.error ?? teamText('unverifiable'))
          setPaused(true)
        } else if (['failed', 'stopped', 'completed'].includes(result.run.status)) {
          setError(result.recommendationError ?? result.run.error ?? teamText('recommendFailed'))
          setRunId(null)
          setBusy(false)
        } else {
          timer = setTimeout(() => void poll(), 1500)
        }
      } catch (cause) {
        if (!disposed) {
          setError(cause instanceof Error ? cause.message : String(cause))
          setPaused(true)
        }
      }
    }
    void poll()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [draft.bindings, runId, paused, target])
  useEffect(
    () => () => {
      sequence.current += 1
    },
    []
  )
  const recommend = async () => {
    if (!context) {
      return
    }
    const request = ++sequence.current
    setBusy(true)
    setError(null)
    setProposal(null)
    setPaused(false)
    try {
      const input = JSON.stringify({ context, draft, instruction, provider })
      if (pendingRequest.current?.input !== input) {
        pendingRequest.current = { input, key: createNonSecureContextUuid() }
      }
      const validated = AgentTeamDraftSchema.safeParse(draft)
      const run = await recommendAgentTeam(target, {
        context,
        name: draft.name,
        purpose: draft.purpose,
        provider,
        ...(validated.success ? { draft: validated.data } : {}),
        instruction,
        requestKey: pendingRequest.current.key
      })
      pendingRequest.current = null
      if (request === sequence.current) {
        setRunId(run.id)
        setLastRun(run)
      }
    } catch (cause) {
      if (request === sequence.current) {
        setError(cause instanceof Error ? cause.message : String(cause))
        setBusy(false)
      }
    }
  }
  return (
    <section className="space-y-3 rounded-lg border border-border bg-muted/30 p-3">
      {!initial ? (
        <TeamField
          label={teamText('recommendChanges')}
          placeholder={teamText('recommendHint')}
          value={instruction}
          onChange={setInstruction}
        />
      ) : null}
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <TeamSelect
          label={teamText('provider')}
          value={provider}
          options={providers.map((entry) => ({
            value: entry.provider,
            label: `${entry.provider}${entry.available ? '' : ` · ${teamText('unconnected')}`}`,
            disabled: !entry.available
          }))}
          onChange={(value) => setProvider(value as TeamProvider)}
        />
        <Button
          disabled={
            busy ||
            !context ||
            !draft.name.trim() ||
            !draft.purpose.trim() ||
            !providers.some((entry) => entry.provider === provider && entry.available)
          }
          onClick={() => void recommend()}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {teamText(busy ? 'recommendPending' : 'recommend')}
        </Button>
      </div>
      {!context ? (
        <p className="text-xs text-muted-foreground">{teamText('emptySessions')}</p>
      ) : null}
      {lastRun?.executions.find((entry) => entry.terminalHandle)?.terminalHandle ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const handle = lastRun.executions.find((entry) => entry.terminalHandle)?.terminalHandle
            if (handle) {
              void openTeamExecution(target, handle).catch((cause: unknown) =>
                setError(String(cause))
              )
            }
          }}
        >
          {teamText('openTerminal')}
        </Button>
      ) : null}
      {paused && runId ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void resumeAgentTeamRun(target, runId)
              .then((run) => {
                setLastRun(run)
                setPaused(false)
                setError(null)
              })
              .catch((cause: unknown) => setError(String(cause)))
          }
        >
          {teamText('checkStatus')}
        </Button>
      ) : null}
      {busy && runId ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void stopAgentTeamRun(target, runId)
              .then(() => {
                setPaused(false)
              })
              .catch((cause: unknown) => setError(String(cause)))
          }
        >
          {teamText('stop')}
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {teamText('recommendFailed')} {error}
        </p>
      ) : null}
      {proposal ? (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">{teamText('proposal')}</h4>
          {proposal.members.map((member) => (
            <div
              key={member.memberId}
              className="rounded-md border border-border bg-card p-3 text-card-foreground"
            >
              <p className="text-sm font-medium">
                {member.persona.displayName} · {member.persona.title} · {member.provider}
              </p>
              <p className="text-xs">{member.role}</p>
              <p className="text-xs text-muted-foreground">
                {member.persona.workStyle} {member.persona.tone}
              </p>
            </div>
          ))}
          <p className="whitespace-pre-wrap text-xs">{proposal.rules}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                onApply(proposal)
                setProposal(null)
              }}
            >
              {teamText('apply')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setProposal(null)}>
              {teamText('keep')}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
