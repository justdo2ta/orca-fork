import { useCallback, useRef } from 'react'
import type { TeamInvoke } from './NativeTeamConversation'

type SendContext = {
  paneKey: string
  targetPtyId: string | null
  draft: string
  disabled: boolean
  hasAttachments: boolean
}

export function useTeamComposerSend(
  send: () => void,
  invoke: TeamInvoke | undefined,
  context: SendContext,
  setDraft: (value: string) => void
) {
  const current = useRef(context)
  current.current = context
  const pending = useRef(false)
  return useCallback(() => {
    if (pending.current || context.disabled) {
      return
    }
    if (context.hasAttachments || !invoke) {
      send()
      return
    }
    const result = invoke(context.draft)
    if (!(result instanceof Promise)) {
      if (result) {
        setDraft('')
      } else {
        send()
      }
      return
    }
    pending.current = true
    void result
      .then((handled) => {
        const next = current.current
        if (
          next.paneKey !== context.paneKey ||
          next.targetPtyId !== context.targetPtyId ||
          next.draft !== context.draft
        ) {
          return
        }
        if (handled) {
          setDraft('')
        } else {
          send()
        }
      })
      .catch(() => {
        // 팀 호출 실패 시 원래 입력을 유지하며 다른 에이전트로 전송하지 않는다.
      })
      .finally(() => {
        pending.current = false
      })
  }, [context, invoke, send, setDraft])
}
