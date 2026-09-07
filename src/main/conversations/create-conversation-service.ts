import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Store } from '../persistence'
import type {
  ConversationAgentCapability,
  ConversationTarget
} from '../../shared/conversation-types'
import { ALL_TUI_AGENTS, TUI_AGENT_DISPLAY_NAMES } from '../../shared/tui-agent-display-names'
import { getCommitMessageAgentCapability } from '../../shared/commit-message-agent-spec'
import { discoverCommitMessageModelsLocal } from '../text-generation/commit-message-text-generation'
import {
  prepareLocalCommitMessageAgentEnv,
  type CommitMessageAgentEnvironmentResolvers
} from '../text-generation/commit-message-agent-environment'
import { ConversationRepository } from './conversation-repository'
import { ConversationService } from './conversation-service'
import {
  enumerateConversationProjects,
  resolveConversationProjectTarget
} from './conversation-targets'
import { probeConversationAgent, runConversationAgent } from './conversation-agent-runner'
import { getSshGitProvider, getSshGitProviderGeneration } from '../providers/ssh-git-dispatch'
import { getSshFilesystemProvider } from '../providers/ssh-filesystem-dispatch'
import type {
  ConversationTargetOptions,
  ResolvedConversationProjectTarget
} from './conversation-targets'
import {
  probeSshConversationAgent,
  runSshConversationAgent,
  readSshConversationProjectContext
} from './conversation-ssh'
import { readConversationProjectContext } from './conversation-project-context'
import { discoverSshConversationModels } from './conversation-ssh-models'

export function createConversationService(
  store: Store,
  directory: string,
  getResolvers: () => CommitMessageAgentEnvironmentResolvers | undefined
): ConversationService {
  let cached:
    | { key: string; expires: number; promise: Promise<ConversationAgentCapability[]> }
    | undefined
  const targetOptions = (): ConversationTargetOptions => ({
    globalWindowsRuntimeDefault: store.getSettings().localWindowsRuntimeDefault,
    isHostSupported: (_setup, host) =>
      host.kind === 'local' ||
      Boolean(
        host.kind === 'ssh' &&
        host.connectionId &&
        getSshGitProvider(host.connectionId) &&
        getSshFilesystemProvider(host.connectionId)?.getTempDir
      )
  })
  const resolveTarget = async (
    target: ConversationTarget
  ): Promise<ResolvedConversationProjectTarget & { executionHostId: string }> => {
    if (target.kind !== 'project') {
      throw new Error('Select a registered project.')
    }
    const resolved = await resolveConversationProjectTarget(store, target, targetOptions())
    return { ...resolved, executionHostId: resolved.host.id }
  }
  const getCapabilities = async (
    target: ConversationTarget
  ): Promise<ConversationAgentCapability[]> => {
    const resolved = target.kind === 'project' ? await resolveTarget(target) : undefined
    const connectionId = resolved?.host.connectionId
    const settings = store.getSettings()
    if (
      process.platform === 'win32' &&
      settings.localAgentRuntime === 'wsl' &&
      target.kind === 'general'
    ) {
      throw new Error(
        'General conversations are not yet available in the selected WSL agent runtime.'
      )
    }
    const key = JSON.stringify([
      settings.disabledTuiAgents,
      settings.agentCmdOverrides,
      settings.activeCodexManagedAccountId,
      settings.activeCodexManagedAccountIdsByRuntime,
      settings.activeClaudeManagedAccountId,
      settings.activeClaudeManagedAccountIdsByRuntime,
      connectionId,
      connectionId ? getSshGitProviderGeneration(connectionId) : null
    ])
    if (cached?.key === key && cached.expires > Date.now()) {
      return cached.promise
    }
    const promise = Promise.all(
      ALL_TUI_AGENTS.filter((id) => !settings.disabledTuiAgents.includes(id)).map(async (id) => {
        let reason =
          connectionId && resolved
            ? await probeSshConversationAgent(connectionId, id, settings, resolved.cwd)
            : await probeConversationAgent(id, settings)
        let models = getCommitMessageAgentCapability(id)?.models ?? []
        let modelNotice: string | undefined
        if (!reason && connectionId) {
          const discovered = await discoverSshConversationModels(connectionId, id, settings)
          if (discovered.success && discovered.catalogOrigin === 'probe') {
            models = discovered.models
          } else {
            models = discovered.success ? discovered.models : models
            models = models.map((model) => ({ ...model, label: `${model.label} (catalog)` }))
            modelNotice = 'Remote model discovery is unavailable. The default catalog is shown.'
          }
        }
        if (!reason && !connectionId) {
          const env = await prepareLocalCommitMessageAgentEnv(id, getResolvers())
          if (env.ok) {
            const discovered = await discoverCommitMessageModelsLocal(
              id,
              env.env,
              settings.agentCmdOverrides[id]
            )
            if (discovered.success) {
              models = discovered.models
            }
          } else {
            reason = 'The selected agent account could not be prepared. Check Agent settings.'
          }
        }
        return {
          id,
          label: TUI_AGENT_DISPLAY_NAMES[id],
          supported: !reason,
          ...(reason || modelNotice ? { reason: reason ?? modelNotice } : {}),
          models
        }
      })
    )
    cached = { key, expires: Date.now() + 60_000, promise }
    return promise
  }
  return new ConversationService({
    repository: new ConversationRepository(join(directory, 'conversations')),
    getProjects: () => enumerateConversationProjects(store, '', targetOptions()),
    resolveProject: resolveTarget,
    getCapabilities,
    projectContext: async (target, question, captured) => {
      const resolved = await resolveTarget(target)
      if (
        captured &&
        (resolved.cwd !== captured.cwd || resolved.host.id !== captured.executionHostId)
      ) {
        throw new Error('Project execution location changed. Start a new conversation.')
      }
      return resolved.host.connectionId
        ? readSshConversationProjectContext(resolved.host.connectionId, resolved.cwd, question)
        : readConversationProjectContext({ cwd: resolved.cwd, question })
    },
    generalCwd: async (id) => {
      const cwd = join(directory, 'conversation-runs', id)
      await mkdir(cwd, { recursive: true, mode: 0o700 })
      return cwd
    },
    run: async (args) => {
      if (args.target.kind === 'project') {
        const resolved = await resolveTarget(args.target)
        if (resolved.cwd !== args.cwd || resolved.host.id !== args.executionHostId) {
          throw new Error('Project execution location changed. Start a new conversation.')
        }
        if (resolved.host.connectionId) {
          return runSshConversationAgent(resolved.host.connectionId, args, store.getSettings())
        }
      }
      // 프로젝트 문맥을 읽은 뒤에도 CLI는 앱 관리 폴더에서 실행한다.
      const cwd = join(directory, 'conversation-runs', args.conversationId)
      await mkdir(cwd, { recursive: true, mode: 0o700 })
      await runConversationAgent({ ...args, cwd }, store.getSettings(), getResolvers())
    }
  })
}
