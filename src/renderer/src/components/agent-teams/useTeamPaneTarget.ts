import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { runtimeEnvironmentIdForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import { findNativeChatTabOwnerWorktreeId } from '@/components/native-chat/pane/ownership/native-chat-tab-owner'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { TeamContext } from '../../../../shared/agent-team-types'

export function useTeamPaneTarget(tabId: string, paneKey: string, suppliedWorktreeId?: string) {
  const worktreeId = useAppStore(
    (state) => suppliedWorktreeId ?? findNativeChatTabOwnerWorktreeId(state, tabId)
  )
  // 같은 작업 공간이 두 호스트에 있으면 undefined로 두어 엉뚱한 기기에서 팀을 실행하지 않는다.
  const environmentId = useAppStore((state) => {
    if (!worktreeId) {
      return undefined
    }
    const owner = runtimeEnvironmentIdForWorkspaceOwner(state, { workspaceId: worktreeId })
    return owner.kind === 'resolved' ? owner.environmentId : undefined
  })
  const target = useMemo<RuntimeClientTarget | null>(
    () =>
      environmentId === undefined
        ? null
        : environmentId
          ? { kind: 'environment', environmentId }
          : { kind: 'local' },
    [environmentId]
  )
  const context = useMemo<TeamContext | null>(
    () => (worktreeId ? { worktreeId, sessionId: paneKey } : null),
    [paneKey, worktreeId]
  )
  return { target, context }
}
