import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type {
  ConversationAgentCapability,
  ConversationTarget
} from '../../shared/conversation-types'
import {
  ALL_TUI_AGENTS,
  TUI_AGENT_DISPLAY_NAMES
} from '../../shared/agent-launch/catalog/tui-agent-display-names'
import { getCommitMessageAgentCapability } from '../../shared/source-control/ai/generation/commit-message-agent-spec'
import { discoverCommitMessageModelsLocal } from '../text-generation/commit-message-text-generation'
import {
  prepareLocalCommitMessageAgentEnv,
  type CommitMessageAgentEnvironmentResolvers
} from '../text-generation/execution/commit-message-agent-environment'
import { ConversationRepository } from './conversation-repository'
import { ConversationService } from './conversation-service'
import {
  enumerateConversationProjects,
  resolveConversationProjectTarget
} from './conversation-targets'
import { probeConversationAgent, runConversationAgent } from './conversation-agent-runner'
import type {
  ConversationTargetOptions,
  ResolvedConversationProjectTarget
} from './conversation-targets'
import { readConversationProjectContext } from './conversation-project-context'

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
    // SSH 호스트는 자체 Orca 서버가 대화를 실행하므로 이 서비스는 로컬 프로젝트만 다룬다.
    isHostSupported: (_setup, host) => host.kind === 'local'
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
    if (target.kind === 'project') {
      await resolveTarget(target)
    }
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
      settings.activeClaudeManagedAccountIdsByRuntime
    ])
    if (cached?.key === key && cached.expires > Date.now()) {
      return cached.promise
    }
    const promise = Promise.all(
      ALL_TUI_AGENTS.filter((id) => !settings.disabledTuiAgents.includes(id)).map(async (id) => {
        let reason = await probeConversationAgent(id, settings)
        let models = getCommitMessageAgentCapability(id)?.models ?? []
        if (!reason) {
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
          ...(reason ? { reason } : {}),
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
      return readConversationProjectContext({ cwd: resolved.cwd, question })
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
      }
      // 프로젝트 문맥을 읽은 뒤에도 CLI는 앱 관리 폴더에서 실행한다.
      const cwd = join(directory, 'conversation-runs', args.conversationId)
      await mkdir(cwd, { recursive: true, mode: 0o700 })
      await runConversationAgent({ ...args, cwd }, store.getSettings(), getResolvers())
    }
  })
}
