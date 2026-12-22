import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react'
import type { ConversationApi } from '../../../../shared/conversation-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { ConversationController } from './conversation-controller'
import { createOwnerState, type ConversationOwnerState } from './conversation-controller-state'

export type ConversationHookOptions = {
  ownerKey?: string
  listVisible?: boolean
  defaultAgentId?: TuiAgent | null
}

export function useConversation(api: ConversationApi, options: ConversationHookOptions = {}) {
  const { ownerKey = 'local', listVisible = true, defaultAgentId = null } = options
  const [, update] = useReducer((value: number) => value + 1, 0)
  const owners = useRef(new Map<string, ConversationOwnerState>())
  const activeController = useRef<ConversationController | null>(null)
  const mounted = useRef(true)
  const controller = useMemo(() => {
    let state = owners.current.get(ownerKey)
    if (!state) {
      state = createOwnerState(null)
      owners.current.set(ownerKey, state)
    }
    const next = new ConversationController(
      api,
      ownerKey,
      state,
      () => mounted.current && activeController.current === next,
      () => {
        if (mounted.current && activeController.current === next) {
          update()
        }
      }
    )
    return next
  }, [api, ownerKey])
  useLayoutEffect(() => {
    activeController.current = controller
    controller.state.onChange = update
    return () => {
      if (activeController.current === controller) {
        activeController.current = null
        controller.state.onChange = null
      }
    }
  }, [controller])
  const state = controller.state

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!state.draftSelection.agentId && defaultAgentId) {
      state.draftSelection = { ...state.draftSelection, agentId: defaultAgentId }
      controller.notify()
    }
  }, [controller, state, defaultAgentId])

  useEffect(() => {
    if (!listVisible && state.initialized) {
      return
    }
    void controller.refreshHistory()
    if (!listVisible) {
      return
    }
    const focus = (): void => {
      void controller.refreshHistory()
    }
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener('focus', focus)
    }
  }, [controller, listVisible, state])

  const hasWorking =
    state.history.some((row) => row.status === 'working') || state.session?.status === 'working'
  useEffect(() => {
    if (!listVisible || !hasWorking) {
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async (): Promise<void> => {
      await controller.refreshHistory()
      if (!cancelled) {
        timer = setTimeout(() => void refresh(), 2000)
      }
    }
    timer = setTimeout(() => void refresh(), 2000)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [controller, listVisible, hasWorking])

  const sessionId = state.session?.id
  const sessionStatus = state.session?.status
  const pending = controller.pending
  useEffect(() => {
    if (!sessionId || sessionStatus !== 'working' || pending) {
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async (): Promise<void> => {
      await controller.poll()
      if (!cancelled) {
        timer = setTimeout(() => void poll(), 700)
      }
    }
    timer = setTimeout(() => void poll(), 700)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [controller, sessionId, sessionStatus, pending])

  return {
    session: state.session,
    history: state.history,
    draft: controller.draft.text,
    draftSelection: state.draftSelection,
    setDraftSelection: controller.setDraftSelection,
    setDraft: controller.setDraft,
    error: state.error,
    pending,
    historyLoading: controller.historyLoading,
    historyError: state.historyError,
    open: controller.open,
    send: controller.send,
    stop: controller.stop,
    newConversation: controller.newConversation,
    renameConversation: controller.renameConversation,
    deleteConversation: controller.deleteConversation,
    reload: controller.reload
  }
}
