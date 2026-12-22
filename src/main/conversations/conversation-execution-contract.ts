import type {
  ConversationAgentCapability,
  ConversationOptions,
  ConversationProject,
  ConversationTarget
} from '../../shared/conversation-types'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import type { ConversationRepository } from './conversation-repository'
import type { ConversationProjectContext } from './conversation-project-context'

export type ConversationServiceDependencies = {
  repository: ConversationRepository
  getProjects(): ConversationProject[] | Promise<ConversationProject[]>
  resolveProject(
    target: ConversationTarget
  ): Promise<{ cwd: string; label: string; executionHostId?: string }>
  getCapabilities(target: ConversationTarget): Promise<ConversationAgentCapability[]>
  projectContext?(
    target: ConversationTarget,
    question: string,
    location: { cwd: string; executionHostId?: string }
  ): Promise<ConversationProjectContext>
  generalCwd(id: string): Promise<string>
  run(args: {
    conversationId: string
    target: ConversationTarget
    agentId: TuiAgent
    options: ConversationOptions
    prompt: string
    cwd: string
    executionHostId?: string
    signal: AbortSignal
    onText(text: string): void
  }): Promise<void>
}
