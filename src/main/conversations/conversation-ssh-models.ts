import { randomUUID } from 'node:crypto'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { planAgentBinary } from '../../shared/commit-message-plan'
import type { TuiAgent } from '../../shared/tui-agent'
import { requireSshGitProvider } from '../providers/ssh-git-dispatch'
import {
  discoverCommitMessageModelsRemote,
  type DiscoverCommitMessageModelsResult
} from '../text-generation/commit-message-text-generation'
import {
  createSshConversationDirectory,
  removeSshConversationDirectory
} from './conversation-ssh-directory'

export async function discoverSshConversationModels(
  connectionId: string,
  agentId: TuiAgent,
  settings: GlobalSettings
): Promise<DiscoverCommitMessageModelsResult> {
  let directory: string | undefined
  let attempted = false
  let confirmedExit = false
  try {
    const provider = requireSshGitProvider(connectionId)
    directory = await createSshConversationDirectory(connectionId)
    const command = planAgentBinary(
      agentId,
      settings.agentCmdOverrides[agentId],
      /^[a-z]:[\\/]|^\\\\/i.test(directory) ? 'literal' : 'escape'
    )
    if (!command.ok || command.prefixArgs.length > 0) {
      return {
        success: false,
        error: 'The remote model command requires an executable without wrapper arguments.'
      }
    }
    const operation = `conversation-models:${randomUUID()}`
    return await discoverCommitMessageModelsRemote(
      agentId,
      directory,
      async (plan, cwd, timeoutMs) => {
        const args =
          agentId === 'claude'
            ? [
                ...plan.args,
                '--safe-mode',
                '--tools',
                '',
                '--strict-mcp-config',
                '--mcp-config',
                '{"mcpServers":{}}'
              ]
            : plan.args
        attempted = true
        const result = await provider.executeCommitMessagePlan(
          { ...plan, binary: command.binary, args },
          cwd,
          timeoutMs,
          operation
        )
        confirmedExit =
          !result.timedOut &&
          (result.exitCode !== null || Boolean(result.spawnError) || Boolean(result.canceled))
        return result
      }
    )
  } catch {
    return {
      success: false,
      error: 'Remote model discovery is unavailable. The default catalog is shown.'
    }
  } finally {
    if (directory && (!attempted || confirmedExit)) {
      await removeSshConversationDirectory(connectionId, directory)
    }
  }
}
