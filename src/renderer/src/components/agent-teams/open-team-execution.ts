import { callRuntimeRpc, type RuntimeClientTarget } from '@/runtime/runtime-rpc-client'
import type { RuntimeTerminalShow } from '../../../../shared/runtime-types'
import { parseWorkspaceKey } from '../../../../shared/workspace-scope'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host'
import {
  activateAndRevealFolderWorkspace,
  activateAndRevealWorktree
} from '@/lib/worktree-activation'
import { focusRuntimeTerminalSurface } from '@/runtime/sync-runtime-graph'
import { focusTerminalTabSurface } from '@/lib/focus-terminal-tab-surface'
import { useAppStore } from '@/store'

export async function openTeamExecution(
  target: RuntimeClientTarget,
  handle: string
): Promise<void> {
  const { terminal } = await callRuntimeRpc<{ terminal: RuntimeTerminalShow }>(
    target,
    'terminal.show',
    { terminal: handle }
  )
  const scope = parseWorkspaceKey(terminal.worktreeId)
  const options = {
    providesInitialSurface: true,
    executionHostId:
      target.kind === 'environment'
        ? toRuntimeExecutionHostId(target.environmentId)
        : terminal.executionHostId,
    ...(target.kind === 'environment' ? { runtimeEnvironmentId: target.environmentId } : {})
  }
  const activated =
    scope?.type === 'folder'
      ? activateAndRevealFolderWorkspace(scope.folderWorkspaceId, options)
      : activateAndRevealWorktree(terminal.worktreeId, options)
  if (!activated) {
    throw new Error('The execution workspace could not be opened.')
  }
  const state = useAppStore.getState()
  state.setActiveTab(terminal.tabId)
  state.closeModal()
  requestAnimationFrame(() => {
    if (!focusRuntimeTerminalSurface(terminal.tabId, terminal.leafId)) {
      focusTerminalTabSurface(terminal.tabId, terminal.leafId)
    }
  })
}
