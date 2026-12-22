import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { SetStateAction } from 'react'
import type {
  ConversationApi,
  ConversationCreate,
  ConversationOptions,
  ConversationProject,
  ConversationSend,
  ConversationSession,
  ConversationSummary
} from '../../../../shared/conversation-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'

export type ConversationDraftSelection = {
  agentId: TuiAgent | null
  options: ConversationOptions
  project: ConversationProject | null
}
export type ConversationDraft = {
  text: string
  createRequestId: string
  createSelectionKey: string | null
  pendingTurn: ConversationSend | null
  submittedText: string | null
}
export type ConversationOwnerState = {
  session: ConversationSession | null
  history: ConversationSummary[]
  drafts: Map<string, ConversationDraft>
  draftSelection: ConversationDraftSelection
  error: string | null
  historyError: string | null
  initialized: boolean
  selectionTouched: boolean
  historyRequest: number
  historyLoading: boolean
  onChange: (() => void) | null
  pending: boolean
  generation: number
}
export function newDraft(): ConversationDraft {
  return {
    text: '',
    createRequestId: createNonSecureContextUuid(),
    createSelectionKey: null,
    pendingTurn: null,
    submittedText: null
  }
}
export function createOwnerState(agentId: TuiAgent | null): ConversationOwnerState {
  return {
    session: null,
    history: [],
    drafts: new Map([['new', newDraft()]]),
    draftSelection: { agentId, options: {}, project: null },
    error: null,
    historyError: null,
    initialized: false,
    selectionTouched: false,
    historyRequest: 0,
    historyLoading: false,
    onChange: null,
    pending: false,
    generation: 0
  }
}
export function creationSelectionKey(
  selection: Omit<ConversationCreate, 'clientRequestId'>
): string {
  const target = selection.target
  return JSON.stringify([
    selection.agentId,
    target.kind,
    target.kind === 'project'
      ? [target.projectId, target.setupId, target.workspaceId ?? null]
      : null,
    selection.options.modelId ?? null,
    selection.options.effortId ?? null
  ])
}
export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
export function selectedStorageKey(ownerKey: string): string {
  return `orca.conversation.selected.${encodeURIComponent(ownerKey)}`
}
export function savedSelection(ownerKey: string): string | null {
  try {
    return localStorage.getItem(selectedStorageKey(ownerKey))
  } catch {
    return null
  }
}
export function saveSelection(ownerKey: string, id: string | null): void {
  try {
    if (id) {
      localStorage.setItem(selectedStorageKey(ownerKey), id)
    } else {
      localStorage.removeItem(selectedStorageKey(ownerKey))
    }
  } catch {
    /* 저장소 제한은 메모리 내 대화 탐색에 영향을 주지 않는다. */
  }
}
export function mergeHistory(
  previous: ConversationSummary[],
  next: ConversationSummary[]
): ConversationSummary[] {
  const rows = new Map(next.map((row) => [row.id, row]))
  const streamingOnly =
    previous.length === next.length &&
    previous.every((row) => {
      const updated = rows.get(row.id)
      return (
        updated &&
        row.status === updated.status &&
        (row.status === 'working' || row.updatedAt === updated.updatedAt)
      )
    })
  if (streamingOnly) {
    return previous.map((row) => rows.get(row.id)!)
  }
  return [...next].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
}

export class ConversationControllerState {
  get pending(): boolean {
    return this.state.pending
  }
  set pending(value: boolean) {
    this.state.pending = value
  }
  get generation(): number {
    return this.state.generation
  }
  set generation(value: number) {
    this.state.generation = value
  }
  get historyRequest(): number {
    return this.state.historyRequest
  }
  set historyRequest(value: number) {
    this.state.historyRequest = value
  }
  get historyLoading(): boolean {
    return this.state.historyLoading
  }
  set historyLoading(value: boolean) {
    this.state.historyLoading = value
  }
  constructor(
    readonly api: ConversationApi,
    readonly ownerKey: string,
    readonly state: ConversationOwnerState,
    readonly active: () => boolean,
    readonly notify: () => void
  ) {}

  get draft(): ConversationDraft {
    return this.draftFor(this.state.session?.id ?? 'new')
  }
  draftFor(id: string): ConversationDraft {
    let draft = this.state.drafts.get(id)
    if (!draft) {
      draft = newDraft()
      this.state.drafts.set(id, draft)
    }
    return draft
  }
  valid(version: number): boolean {
    return this.active() && version === this.generation
  }
  setDraft = (value: SetStateAction<string>): void => {
    this.state.selectionTouched = true
    this.draft.text = typeof value === 'function' ? value(this.draft.text) : value
    this.notify()
  }
  setDraftSelection = (value: SetStateAction<ConversationDraftSelection>): void => {
    this.state.selectionTouched = true
    this.state.draftSelection =
      typeof value === 'function' ? value(this.state.draftSelection) : value
    this.notify()
  }
  accept(next: ConversationSession): void {
    const draft = this.draftFor(next.id)
    if (next.status !== 'working' && draft.submittedText) {
      if (next.status === 'failed' && !draft.text) {
        draft.text = draft.submittedText
      }
      draft.submittedText = null
    }
    this.state.session = next
    saveSelection(this.ownerKey, next.id)
    this.notify()
  }
  begin(): number | null {
    if (!this.active() || this.pending) {
      return null
    }
    this.pending = true
    this.state.error = null
    this.state.selectionTouched = true
    this.notify()
    return ++this.generation
  }
  finish(version: number): void {
    if (version === this.generation) {
      this.pending = false
      this.notify()
      this.state.onChange?.()
    }
  }
}
