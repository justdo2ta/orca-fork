import { useCallback, useEffect, useRef, useState } from 'react'
import type { TeamCatalog, TeamSaveInput, TeamContext } from '../../../shared/agent-team-types'
import { listAgentTeams, saveAgentTeam, supportsAgentTeams } from '@/runtime/agent-team-client'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'

const EMPTY: TeamCatalog = { teams: [], projects: [], sessions: [], providers: [] }
export function agentTeamTargetKey(target: RuntimeClientTarget | null): string {
  return target?.kind === 'environment'
    ? `environment:${target.environmentId}`
    : (target?.kind ?? 'unresolved')
}

export const AGENT_TEAMS_CHANGED_EVENT = 'orca-agent-teams-changed'

export function useAgentTeams(target: RuntimeClientTarget | null, context?: TeamContext | null) {
  const key = `${agentTeamTargetKey(target)}:${context?.worktreeId ?? ''}:${context?.sessionId ?? ''}`
  const current = useRef({ target, key, context, sequence: 0 })
  current.current.target = target
  current.current.key = key
  current.current.context = context
  const [catalog, setCatalog] = useState<TeamCatalog>(EMPTY)
  const [status, setStatus] = useState<'loading' | 'supported' | 'unsupported' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const refresh = useCallback(async () => {
    const resolved = current.current.target
    const sequence = ++current.current.sequence
    if (!resolved) {
      return
    }
    try {
      const supported = await supportsAgentTeams(resolved)
      const next = supported ? await listAgentTeams(resolved, current.current.context) : EMPTY
      if (current.current.key !== key || sequence !== current.current.sequence) {
        return
      }
      setCatalog(next)
      setStatus(supported ? 'supported' : 'unsupported')
      setError(null)
    } catch (cause) {
      if (current.current.key !== key || sequence !== current.current.sequence) {
        return
      }
      setStatus('error')
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }, [key])

  useEffect(() => {
    const requestState = current.current
    setCatalog(EMPTY)
    setStatus('loading')
    setError(null)
    setBusy(false)
    void refresh()
    return () => {
      requestState.sequence += 1
    }
  }, [refresh])
  useEffect(() => {
    const changed = () => {
      void refresh()
    }
    window.addEventListener(AGENT_TEAMS_CHANGED_EVENT, changed)
    return () => window.removeEventListener(AGENT_TEAMS_CHANGED_EVENT, changed)
  }, [refresh])

  const save = async (input: TeamSaveInput) => {
    const resolved = current.current.target
    if (!resolved) {
      throw new Error('Runtime host is unavailable.')
    }
    setBusy(true)
    setError(null)
    try {
      const team = await saveAgentTeam(resolved, input)
      if (current.current.key === key) {
        await refresh()
      }
      window.dispatchEvent(new Event(AGENT_TEAMS_CHANGED_EVENT))
      return team
    } catch (cause) {
      if (current.current.key === key) {
        setError(cause instanceof Error ? cause.message : String(cause))
      }
      throw cause
    } finally {
      if (current.current.key === key) {
        setBusy(false)
      }
    }
  }
  return { catalog, status, error, busy, refresh, save, key }
}
