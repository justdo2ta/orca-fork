import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentTeam, TeamContext, TeamRun } from '../../../../shared/agent-team-types'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  followupAgentTeamRun,
  listAgentTeamRuns,
  resolveAgentTeam,
  resumeAgentTeamRun,
  startAgentTeam,
  stopAgentTeamRun
} from '@/runtime/agent-team-client'
import { agentTeamTargetKey } from '@/hooks/useAgentTeams'
import { teamText } from './team-copy'
import { openTeamExecution } from './open-team-execution'

export function useTeamRuns(
  target: RuntimeClientTarget | null,
  context: TeamContext | null,
  enabled: boolean
) {
  const key = `${agentTeamTargetKey(target)}:${context?.worktreeId}:${context?.sessionId}`
  const current = useRef({ key, target, context })
  current.current = { key, target, context }
  const [runs, setRuns] = useState<TeamRun[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [candidates, setCandidates] = useState<AgentTeam[]>([])
  const pending = useRef(new Map<string, string>())
  const locked = useRef(false)
  const refresh = useCallback(async () => {
    const snapshot = current.current
    if (!snapshot.target || !snapshot.context || !enabled) {
      return
    }
    try {
      const next = await listAgentTeamRuns(snapshot.target, snapshot.context)
      if (current.current.key === snapshot.key) {
        setRuns(next)
      }
    } catch (cause) {
      if (current.current.key === snapshot.key) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
    }
  }, [enabled])
  useEffect(() => {
    setRuns([])
    setCandidates([])
    setError(null)
    setBusy(false)
    locked.current = false
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      await refresh()
      if (!disposed && enabled) {
        timer = setTimeout(() => void poll(), 1800)
      }
    }
    void poll()
    return () => {
      disposed = true
      clearTimeout(timer)
    }
  }, [enabled, key, refresh])
  const act = async (
    operation: (target: RuntimeClientTarget, context: TeamContext) => Promise<TeamRun | null>
  ): Promise<boolean> => {
    const snapshot = current.current
    if (!snapshot.target || !snapshot.context || locked.current) {
      return false
    }
    locked.current = true
    setBusy(true)
    setError(null)
    try {
      const run = await operation(snapshot.target, snapshot.context)
      if (current.current.key !== snapshot.key) {
        return false
      }
      if (run) {
        setRuns((previous) => [run, ...previous.filter((entry) => entry.id !== run.id)])
        setCandidates([])
      }
      return Boolean(run)
    } catch (cause) {
      if (current.current.key === snapshot.key) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
      return false
    } finally {
      if (current.current.key === snapshot.key) {
        locked.current = false
        setBusy(false)
      }
    }
  }
  const requestKey = (intent: string) => {
    const lookup = `${key}:${intent}`
    const value = pending.current.get(lookup) ?? createNonSecureContextUuid()
    pending.current.set(lookup, value)
    return { value, clear: () => pending.current.delete(lookup) }
  }
  const start = (input: string, teamId?: string) =>
    act(async (resolvedTarget, resolvedContext) => {
      const result = await resolveAgentTeam(resolvedTarget, {
        context: resolvedContext,
        input,
        ...(teamId ? { teamId } : {})
      })
      if (!result.team || result.resolution !== 'matched') {
        setCandidates(result.candidates)
        setError(
          result.reason ?? teamText(result.resolution === 'ambiguous' ? 'chooseTeam' : 'noMatch')
        )
        return null
      }
      const request = requestKey(`start:${result.team.id}:${input}`)
      const run = await startAgentTeam(resolvedTarget, {
        context: resolvedContext,
        input,
        teamId: result.team.id,
        requestKey: request.value
      })
      request.clear()
      return run
    })
  const followup = (id: string, memberId: string, input: string) =>
    act(async (resolvedTarget) => {
      const request = requestKey(`followup:${id}:${memberId}:${input}`)
      const run = await followupAgentTeamRun(resolvedTarget, {
        id,
        memberId,
        input,
        requestKey: request.value
      })
      request.clear()
      return run
    })
  const stop = (id: string) => act((resolvedTarget) => stopAgentTeamRun(resolvedTarget, id))
  const resume = (id: string) => act((resolvedTarget) => resumeAgentTeamRun(resolvedTarget, id))
  const openTerminal = async (handle: string): Promise<boolean> => {
    if (!current.current.target) {
      return false
    }
    try {
      await openTeamExecution(current.current.target, handle)
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return false
    }
  }
  return { runs, error, busy, candidates, start, followup, stop, resume, refresh, openTerminal }
}
