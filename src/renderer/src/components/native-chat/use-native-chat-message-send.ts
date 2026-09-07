import { useCallback, type Dispatch, type SetStateAction } from 'react'
import { useAppStore } from '@/store'
import {
  sendNativeChatMessage,
  sendNativeChatTypedCommand,
  sendNativeChatMessageWithImageAttachments,
  submitNativeChatPrompt,
  type NativeChatSendHandle
} from './native-chat-runtime-send'
import { resolveNativeChatLaunchDraftSend } from './native-chat-launch-draft-send'
import { isSlashCommandDraft } from '../../../../shared/native-chat-slash-commands'
import { emitNativeChatMessageSent } from '@/lib/native-chat-telemetry'
import { pushHistory, type HistoryState } from './native-chat-composer-state'
import {
  nativeChatComposerTargetIsRemote,
  type NativeChatResolvedTarget
} from './native-chat-composer-target'
import type { NativeChatComposerProps } from './native-chat-composer-types'
import type { useNativeChatSessionOptions } from './use-native-chat-session-options'
import type { useNativeChatPickerState } from './use-native-chat-picker-state'
import type { NativeChatSendLifecycle } from './use-native-chat-send-lifecycle'

type Options = Pick<
  NativeChatComposerProps,
  | 'agent'
  | 'terminalTabId'
  | 'launchDraft'
  | 'launchDraftResolved'
  | 'readTerminalScreen'
  | 'onOptimisticSend'
  | 'onSlashCommand'
> & {
  classifySend: ReturnType<typeof useNativeChatPickerState>['classifySend']
  clearSkillOrigin: () => void
  clearImageAttachments: () => void
  draft: string
  imageAttachments: { path: string }[]
  disabled: boolean
  isDispatchingSessionOption: boolean
  resolveTarget: () => NativeChatResolvedTarget | null
  sessionOptionsSurface: ReturnType<typeof useNativeChatSessionOptions>['surface']
  trackPendingSend: NativeChatSendLifecycle['trackPendingSend']
  setDraft: Dispatch<SetStateAction<string>>
  setCaret: Dispatch<SetStateAction<number>>
  setHistory: Dispatch<SetStateAction<HistoryState>>
  setNotice: Dispatch<SetStateAction<string | null>>
}

export function useNativeChatMessageSend({
  agent,
  classifySend,
  clearSkillOrigin,
  clearImageAttachments,
  draft,
  imageAttachments,
  disabled,
  isDispatchingSessionOption,
  launchDraft,
  launchDraftResolved = false,
  readTerminalScreen,
  resolveTarget,
  onOptimisticSend,
  onSlashCommand,
  sessionOptionsSurface,
  terminalTabId,
  trackPendingSend,
  setDraft,
  setCaret,
  setHistory,
  setNotice
}: Options): () => void {
  return useCallback(() => {
    const text = draft
    const imagePaths = imageAttachments.map((attachment) => attachment.path)
    if ((text.trim() === '' && imagePaths.length === 0) || disabled) {
      return
    }
    if (isDispatchingSessionOption) {
      return
    }
    const target = resolveTarget()
    if (!target) {
      return
    }
    const classification = classifySend(text)
    const { sendOptions } = resolveNativeChatLaunchDraftSend({
      launchDraft,
      launchDraftResolved,
      agent,
      readScreen: () => readTerminalScreen?.()
    })
    let pendingHandle: NativeChatSendHandle | null = null
    if (classification !== 'chat' && imagePaths.length === 0) {
      pendingHandle =
        agent === 'codex' && isSlashCommandDraft(text)
          ? sendNativeChatTypedCommand(target.settings, target.ptyId, text)
          : sendNativeChatMessage(target.settings, target.ptyId, text, sendOptions)
    } else if (imagePaths.length > 0) {
      pendingHandle = sendNativeChatMessageWithImageAttachments(
        target.settings,
        target.ptyId,
        text,
        imagePaths,
        sendOptions
      )
    } else if (text.trim().length > 0) {
      pendingHandle = sendNativeChatMessage(target.settings, target.ptyId, text, sendOptions)
    } else {
      submitNativeChatPrompt(target.settings, target.ptyId)
    }
    if (classification !== 'chat') {
      if (pendingHandle) {
        trackPendingSend(pendingHandle)
      }
      if (classification === 'command') {
        onSlashCommand?.(text.trim())
        sessionOptionsSurface?.recordOutgoingCommand(text.trim())
      }
    } else {
      const pendingId = onOptimisticSend?.(text, imagePaths)
      if (pendingHandle) {
        trackPendingSend(pendingHandle, pendingId)
      }
    }
    emitNativeChatMessageSent({
      agent,
      runtime: nativeChatComposerTargetIsRemote(target.ptyId) ? 'remote' : 'local'
    })
    setHistory((prev) => pushHistory(prev, text))
    setDraft('')
    setCaret(0)
    clearSkillOrigin()
    clearImageAttachments()
    setNotice(null)
    useAppStore.getState().clearNativeChatLaunchDraft(terminalTabId)
  }, [
    agent,
    classifySend,
    clearSkillOrigin,
    clearImageAttachments,
    draft,
    imageAttachments,
    disabled,
    isDispatchingSessionOption,
    launchDraft,
    launchDraftResolved,
    readTerminalScreen,
    resolveTarget,
    onOptimisticSend,
    onSlashCommand,
    sessionOptionsSurface,
    terminalTabId,
    trackPendingSend,
    setDraft,
    setCaret,
    setHistory,
    setNotice
  ])
}
