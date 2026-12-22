import { randomUUID } from 'node:crypto'
import {
  conversationCreateFingerprint,
  validateConversationRequestKey
} from './conversation-request-identity'
import type {
  ConversationAgentCapability,
  ConversationApi,
  ConversationCreate,
  ConversationOptions,
  ConversationProject,
  ConversationSend,
  ConversationSession,
  ConversationTarget
} from '../../shared/conversation-types'
import { buildConversationPrompt } from './conversation-prompt'
import {
  deleteConversationSession,
  listConversationSummaries,
  renameConversationSession,
  touchConversationSession
} from './conversation-session-management'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import { readConversationProjectContext } from './conversation-project-context'
import type { ConversationRecord } from './conversation-repository'
import type { ConversationServiceDependencies } from './conversation-execution-contract'
export type { ConversationServiceDependencies } from './conversation-execution-contract'

export class ConversationService implements ConversationApi {
  private readonly records = new Map<string, ConversationRecord>()
  private readonly running = new Map<string, AbortController>()
  private initialized?: Promise<void>
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly dependencies: ConversationServiceDependencies) {}

  private initialize(): Promise<void> {
    this.initialized ??= (async () => {
      for (const record of await this.dependencies.repository.list()) {
        if (record.session.status === 'working') {
          record.session.status = 'failed'
          record.session.executionVerdict = 'unverifiable'
          record.session.error =
            'Previous execution is unverifiable after restart. Start a new conversation to avoid duplicating it.'
          delete record.session.activeTurnId
          touchConversationSession(record.session)
          await this.dependencies.repository.save(record)
        }
        this.records.set(record.session.id, record)
      }
    })()
    return this.initialized
  }

  private serial<T>(action: () => Promise<T>): Promise<T> {
    const next = this.queue.then(async () => {
      await this.initialize()
      return action()
    })
    this.queue = next.catch(() => undefined)
    return next
  }

  private record(id: string): ConversationRecord {
    const record = this.records.get(id)
    if (!record) {
      throw new Error('Conversation not found')
    }
    return record
  }

  private async validate(
    agentId: TuiAgent,
    target: ConversationTarget,
    options: ConversationOptions
  ): Promise<void> {
    const capability = (await this.dependencies.getCapabilities(target)).find(
      (item) => item.id === agentId
    )
    if (!capability?.supported) {
      throw new Error(capability?.reason ?? 'Agent is unavailable for this conversation')
    }
    const model = capability.models.find((item) => item.id === options.modelId)
    if (options.modelId && !model) {
      throw new Error('Unsupported conversation model')
    }
    if (options.effortId && !model?.thinkingLevels?.some((item) => item.id === options.effortId)) {
      throw new Error('Unsupported conversation effort')
    }
  }

  capabilities(target: ConversationTarget): Promise<ConversationAgentCapability[]> {
    return this.dependencies.getCapabilities(target)
  }

  async projects(query: string): Promise<ConversationProject[]> {
    const search = query.trim().toLowerCase()
    return (await this.dependencies.getProjects()).filter((project) =>
      `${project.label} ${project.path} ${project.hostLabel}`.toLowerCase().includes(search)
    )
  }

  async list(): ReturnType<ConversationApi['list']> {
    await this.initialize()
    return listConversationSummaries(this.records)
  }

  async get(id: string): Promise<ConversationSession> {
    await this.initialize()
    return structuredClone(this.record(id).session)
  }

  rename(id: string, title: string): Promise<ConversationSession> {
    return this.serial(() =>
      renameConversationSession(this.dependencies.repository, this.records, id, title)
    )
  }

  delete(id: string): Promise<void> {
    return this.serial(() =>
      deleteConversationSession(this.dependencies.repository, this.records, this.running, id)
    )
  }

  create(args: ConversationCreate): Promise<ConversationSession> {
    return this.serial(async () => {
      validateConversationRequestKey(args.clientRequestId)
      const fingerprint = conversationCreateFingerprint(args)
      const existing = [...this.records.values()].find(
        (item) => item.createKey === args.clientRequestId
      )
      if (existing) {
        if (existing.createFingerprint !== fingerprint) {
          throw new Error('Create request ID was already used with different parameters')
        }
        return structuredClone(existing.session)
      }
      await this.validate(args.agentId, args.target, args.options)
      const resolved =
        args.target.kind === 'project'
          ? await this.dependencies.resolveProject(args.target)
          : undefined
      const now = Date.now()
      const record: ConversationRecord = {
        createKey: args.clientRequestId,
        createFingerprint: fingerprint,
        turns: Object.create(null),
        resolvedCwd: resolved?.cwd,
        resolvedExecutionHostId: resolved?.executionHostId,
        session: {
          id: randomUUID(),
          title: 'New conversation',
          agentId: args.agentId,
          target: structuredClone(args.target),
          targetLabel: resolved?.label ?? 'General',
          options: structuredClone(args.options),
          revision: 0,
          createdAt: now,
          updatedAt: now,
          status: 'idle',
          messages: [],
          citations: []
        }
      }
      await this.dependencies.repository.save(record)
      this.records.set(record.session.id, record)
      return structuredClone(record.session)
    })
  }

  send(args: ConversationSend): Promise<ConversationSession> {
    return this.serial(async () => {
      validateConversationRequestKey(args.clientTurnId)
      if (typeof args.text !== 'string' || !args.text.trim() || args.text.length > 32_000) {
        throw new Error('Question must contain between 1 and 32000 characters')
      }
      const record = this.record(args.conversationId)
      if (Object.hasOwn(record.turns, args.clientTurnId)) {
        if (record.turns[args.clientTurnId] !== args.text) {
          throw new Error('Turn ID was already used with different text')
        }
        return structuredClone(record.session)
      }
      const session = record.session
      if (session.executionVerdict === 'unverifiable') {
        throw new Error(
          'Previous execution is unverifiable. Start a new conversation to avoid duplicating it.'
        )
      }
      if (session.status === 'working' || session.revision !== args.expectedRevision) {
        throw new Error('Conversation changed or is busy. Refresh before sending.')
      }
      await this.validate(session.agentId, session.target, session.options)
      const updated = structuredClone(record)
      Object.defineProperty(updated.turns, args.clientTurnId, {
        value: args.text,
        enumerable: true
      })
      updated.session.messages.push(
        { id: args.clientTurnId, role: 'user', text: args.text, createdAt: Date.now() },
        { id: `${args.clientTurnId}-reply`, role: 'assistant', text: '', createdAt: Date.now() }
      )
      updated.session.title =
        session.messages.length === 0 && !record.titleEdited
          ? args.text.trim().slice(0, 80)
          : session.title
      updated.session.status = 'working'
      delete updated.session.executionVerdict
      updated.session.activeTurnId = args.clientTurnId
      delete updated.session.error
      touchConversationSession(updated.session)
      await this.dependencies.repository.save(updated)
      this.records.set(session.id, updated)
      const controller = new AbortController()
      this.running.set(session.id, controller)
      const snapshot = structuredClone(updated.session)
      void this.execute(updated, args.text, controller)
      return snapshot
    })
  }

  stop(id: string, turnId: string): Promise<ConversationSession> {
    return this.serial(async () => {
      const { session } = this.record(id)
      if (session.status !== 'working') {
        return structuredClone(session)
      }
      if (session.activeTurnId !== turnId) {
        throw new Error('Active conversation turn changed')
      }
      this.running.get(id)?.abort()
      return structuredClone(session)
    })
  }

  private async execute(
    record: ConversationRecord,
    question: string,
    controller: AbortController
  ): Promise<void> {
    const session = record.session
    let status: ConversationSession['status'] = 'idle'
    let verdict: ConversationSession['executionVerdict'] = 'exited'
    let failure: string | undefined
    try {
      const location =
        session.target.kind === 'project'
          ? await this.dependencies.resolveProject(session.target)
          : { cwd: await this.dependencies.generalCwd(session.id), executionHostId: 'local' }
      const { cwd, executionHostId } = location
      if (
        (record.resolvedCwd && record.resolvedCwd !== cwd) ||
        (record.resolvedExecutionHostId && record.resolvedExecutionHostId !== executionHostId)
      ) {
        throw new Error('Project location changed. Start a new conversation.')
      }
      controller.signal.throwIfAborted()
      const context =
        session.target.kind === 'project'
          ? await (this.dependencies.projectContext?.(session.target, question, location) ??
              readConversationProjectContext({ cwd, question }))
          : undefined
      controller.signal.throwIfAborted()
      session.citations = context?.citations ?? []
      session.contextTruncated = context?.truncated
      const { prompt, historyTruncated } = buildConversationPrompt(session, context)
      session.historyTruncated = historyTruncated
      await this.dependencies.run({
        conversationId: session.id,
        target: session.target,
        agentId: session.agentId,
        options: session.options,
        prompt,
        cwd,
        executionHostId,
        signal: controller.signal,
        onText: (text) => {
          if (!controller.signal.aborted && this.running.get(session.id) === controller) {
            session.executionVerdict = 'live'
            session.messages.at(-1)!.text = text.slice(0, 200_000)
            touchConversationSession(session)
          }
        }
      })
      status = controller.signal.aborted ? 'stopped' : 'idle'
    } catch (error) {
      const unverifiable =
        error instanceof Error && 'code' in error && error.code === 'HOST_UNVERIFIABLE'
      verdict = unverifiable ? 'unverifiable' : 'exited'
      status = controller.signal.aborted && !unverifiable ? 'stopped' : 'failed'
      if (!controller.signal.aborted || unverifiable) {
        failure = error instanceof Error ? error.message : 'Conversation failed'
      }
    } finally {
      await this.serial(async () => {
        if (this.records.get(session.id) !== record) {
          return
        }
        this.running.delete(session.id)
        delete session.activeTurnId
        session.status = status
        session.executionVerdict = verdict
        session.error = failure
        touchConversationSession(session)
        try {
          await this.dependencies.repository.save(record)
        } catch {
          session.status = 'failed'
          session.error =
            'Could not save the conversation. Your response remains available until the app closes.'
        }
      })
    }
  }
}
