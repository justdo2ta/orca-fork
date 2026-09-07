import { useCallback, useRef } from 'react'
import { NativeTeamConversation, type TeamInvoke } from './NativeTeamConversation'

export function useNativeTeamConversation(tabId: string, paneKey: string, visible: boolean) {
  const invokeRef = useRef<TeamInvoke | null>(null)
  const register = useCallback((invoke: TeamInvoke | null) => {
    invokeRef.current = invoke
  }, [])
  const invoke = useCallback<TeamInvoke>((text) => invokeRef.current?.(text) ?? false, [])
  return {
    invoke,
    panel: (
      <NativeTeamConversation
        tabId={tabId}
        paneKey={paneKey}
        visible={visible}
        onRegister={register}
      />
    )
  }
}
