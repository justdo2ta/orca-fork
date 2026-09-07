import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { getRuntimeEnvironmentIdForWorktree } from '@/lib/worktree-runtime-owner'
import { findTerminalTabWorktreeId } from '@/components/native-chat/native-chat-file-link'
import type { RuntimeClientTarget } from '@/runtime/runtime-rpc-client'
import type { TeamContext } from '../../../../shared/agent-team-types'

export function useTeamPaneTarget(tabId: string, paneKey: string, suppliedWorktreeId?: string) {
  const worktreeId = useAppStore(
    (state) => suppliedWorktreeId ?? findTerminalTabWorktreeId(state.tabsByWorktree, tabId)
  )
  const environmentId = useAppStore((state) =>
    worktreeId ? getRuntimeEnvironmentIdForWorktree(state, worktreeId) : null
  )
  const target = useMemo<RuntimeClientTarget | null>(
    () =>
      worktreeId
        ? environmentId
          ? { kind: 'environment', environmentId }
          : { kind: 'local' }
        : null,
    [environmentId, worktreeId]
  )
  const context = useMemo<TeamContext | null>(
    () => (worktreeId ? { worktreeId, sessionId: paneKey } : null),
    [paneKey, worktreeId]
  )
  return { target, context }
}
