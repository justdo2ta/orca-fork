import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { ConversationCreate, ConversationSend } from '../../../../shared/conversation-types'
import { renameConversation, deleteConversation } from './conversation-session-management'
import {
  ConversationControllerState,
  creationSelectionKey,
  errorText,
  mergeHistory,
  newDraft,
  savedSelection,
  saveSelection
} from './conversation-controller-state'

export class ConversationController extends ConversationControllerState {
  renameConversation = (id: string, title: string): Promise<boolean> =>
    renameConversation(this, id, title)

  deleteConversation = (id: string): Promise<boolean> => deleteConversation(this, id)

  refreshHistory = async (): Promise<void> => {
    const request = ++this.historyRequest
    this.historyLoading = true
    this.notify()
    try {
      const rows = await this.api.list()
      if (!this.active() || request !== this.historyRequest) {
        return
      }
      this.state.history = mergeHistory(this.state.history, rows)
      this.state.historyError = null
      if (!this.state.initialized) {
        this.state.initialized = true
        const selected = savedSelection(this.ownerKey)
        if (
          !this.state.selectionTouched &&
          !this.state.session &&
          selected &&
          rows.some((row) => row.id === selected)
        ) {
          await this.open(selected)
        }
      }
    } catch (cause) {
      if (this.active() && request === this.historyRequest) {
        this.state.historyError = errorText(cause)
      }
    } finally {
      if (this.active() && request === this.historyRequest) {
        this.historyLoading = false
        this.notify()
      }
    }
  }

  newConversation = (): boolean => {
    if (this.pending || !this.active()) {
      return false
    }
    this.state.selectionTouched = true
    if (!this.state.session) {
      return true
    }
    this.generation += 1
    this.state.session = null
    this.state.error = null
    saveSelection(this.ownerKey, null)
    this.notify()
    return true
  }

  open = async (id: string): Promise<boolean> => {
    if (this.state.session?.id === id) {
      return true
    }
    const version = this.begin()
    if (version === null) {
      return false
    }
    try {
      const next = await this.api.get(id)
      if (!this.valid(version)) {
        return false
      }
      this.state.historyError = null
      this.accept(next)
      return true
    } catch (cause) {
      if (this.valid(version)) {
        this.state.historyError = errorText(cause)
        this.notify()
      }
      return false
    } finally {
      this.finish(version)
    }
  }

  send = async (selection: Omit<ConversationCreate, 'clientRequestId'>): Promise<void> => {
    const draft = this.draft
    const text = draft.text.trim()
    const session = this.state.session
    if (!text || session?.status === 'working' || session?.executionVerdict === 'unverifiable') {
      return
    }
    const version = this.begin()
    if (version === null) {
      return
    }
    try {
      if (!session) {
        const selectionKey = creationSelectionKey(selection)
        if (draft.createSelectionKey && draft.createSelectionKey !== selectionKey) {
          draft.createRequestId = createNonSecureContextUuid()
        }
        draft.createSelectionKey = selectionKey
      }
      const current =
        session ?? (await this.api.create({ ...selection, clientRequestId: draft.createRequestId }))
      if (!this.valid(version)) {
        return
      }
      if (!session) {
        this.state.drafts.set(current.id, draft)
        this.state.drafts.set('new', newDraft())
        this.state.draftSelection = { agentId: selection.agentId, options: {}, project: null }
      }
      this.accept(current)
      const previous = draft.pendingTurn
      // 접수 결과가 유실된 질문의 재시도 식별자를 세션 이동 후에도 유지한다.
      const request: ConversationSend =
        previous?.conversationId === current.id && previous.text === text
          ? previous
          : {
              conversationId: current.id,
              clientTurnId: createNonSecureContextUuid(),
              expectedRevision: current.revision,
              text
            }
      draft.pendingTurn = request
      const next = await this.api.send(request)
      if (!this.valid(version)) {
        return
      }
      draft.submittedText = text
      draft.pendingTurn = null
      if (draft.text.trim() === text) {
        draft.text = ''
      }
      this.accept(next)
      void this.refreshHistory()
    } catch (cause) {
      if (!this.valid(version)) {
        return
      }
      this.state.error = errorText(cause)
      const request = draft.pendingTurn
      if (request) {
        try {
          const latest = await this.api.get(request.conversationId)
          if (this.valid(version)) {
            this.accept(latest)
            draft.pendingTurn = { ...request, expectedRevision: latest.revision }
          }
        } catch {
          /* 연결 실패 시 초안과 재전송 식별자를 유지한다. */
        }
      }
    } finally {
      this.finish(version)
    }
  }

  stop = async (): Promise<void> => {
    const session = this.state.session
    if (!session?.activeTurnId) {
      return
    }
    const version = this.begin()
    if (version === null) {
      return
    }
    try {
      const next = await this.api.stop(session.id, session.activeTurnId)
      if (this.valid(version)) {
        this.accept(next)
        void this.refreshHistory()
      }
    } catch (cause) {
      if (this.valid(version)) {
        this.state.error = errorText(cause)
      }
    } finally {
      this.finish(version)
    }
  }

  poll = async (): Promise<void> => {
    const session = this.state.session
    const version = this.generation
    if (!session || session.status !== 'working' || this.pending) {
      return
    }
    try {
      const next = await this.api.get(session.id)
      if (!this.valid(version) || this.state.session?.id !== next.id) {
        return
      }
      if (this.state.session.revision > next.revision) {
        return
      }
      this.state.error = null
      this.accept(next)
      if (next.status !== 'working') {
        void this.refreshHistory()
      }
    } catch (cause) {
      if (this.valid(version)) {
        this.state.error = errorText(cause)
        this.notify()
      }
    }
  }

  reload = (): void => {
    void this.refreshHistory()
  }
}
