import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { RuntimeTerminalShow } from '../../../../shared/terminal/runtime/runtime-terminal-contracts'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host/execution-host'
import {
  activateAndRevealFolderWorkspace,
  activateAndRevealWorktree
} from '@/lib/workspace/activation/worktree-activation'
import { focusRuntimeTerminalSurface } from '@/runtime/hosted-terminals/mounted-surfaces/mounted-terminal-tab-registry'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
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
