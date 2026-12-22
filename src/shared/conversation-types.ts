import type { TuiAgent } from './agent-launch/catalog/tui-agent'
import type { CommitMessageModelCapability } from './source-control/ai/generation/commit-message-agent-spec'

export type ConversationTarget =
  | { kind: 'general' }
  | { kind: 'project'; projectId: string; setupId: string; workspaceId?: string }

export type ConversationOptions = { modelId?: string; effortId?: string }

export type ConversationAgentCapability = {
  id: TuiAgent
  label: string
  supported: boolean
  reason?: string
  models: CommitMessageModelCapability[]
}

export type ConversationProject = {
  projectId: string
  setupId: string
  workspaceId?: string
  label: string
  path: string
  hostLabel: string
  supported: boolean
  reason?: string
}

export type ConversationMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: number
}

export type ConversationCitation = { path: string; startLine: number; endLine: number }

export type ConversationSession = {
  id: string
  title: string
  agentId: TuiAgent
  target: ConversationTarget
  targetLabel: string
  options: ConversationOptions
  revision: number
  createdAt: number
  updatedAt: number
  status: 'idle' | 'working' | 'failed' | 'stopped'
  executionVerdict?: 'live' | 'unverifiable' | 'exited'
  messages: ConversationMessage[]
  activeTurnId?: string
  error?: string
  citations: ConversationCitation[]
  contextTruncated?: boolean
  historyTruncated?: boolean
}

export type ConversationSummary = Omit<ConversationSession, 'messages' | 'citations'>

export type ConversationCreate = {
  clientRequestId: string
  agentId: TuiAgent
  target: ConversationTarget
  options: ConversationOptions
}

export type ConversationSend = {
  conversationId: string
  clientTurnId: string
  expectedRevision: number
  text: string
}

export type ConversationApi = {
  capabilities(target: ConversationTarget): Promise<ConversationAgentCapability[]>
  projects(query: string): Promise<ConversationProject[]>
  list(): Promise<ConversationSummary[]>
  get(id: string): Promise<ConversationSession>
  rename?(id: string, title: string): Promise<ConversationSession>
  delete?(id: string): Promise<void>
  create(args: ConversationCreate): Promise<ConversationSession>
  send(args: ConversationSend): Promise<ConversationSession>
  stop(id: string, turnId: string): Promise<ConversationSession>
}
