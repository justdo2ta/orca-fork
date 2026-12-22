import { useCallback, useLayoutEffect, useRef } from 'react'
import { translate } from '@/i18n/i18n'
import { registerSettingsLeaveGuard } from './settings-leave-guard'
import type { SettingsStoreModel } from './use-settings-store-model'

export type SettingsDiscardGuardModel = Pick<
  SettingsStoreModel,
  | 'closeSettingsPage'
  | 'confirm'
  | 'hasUnsavedAgentResourceChanges'
  | 'hasUnsavedBranchPromptChanges'
  | 'hasUnsavedChatPromptChanges'
  | 'hasUnsavedCommitPromptChanges'
  | 'setAgentResourceDiscardSignal'
  | 'setHasUnsavedAgentResourceChanges'
  | 'setHasUnsavedBranchPromptChanges'
  | 'setHasUnsavedChatPromptChanges'
  | 'setHasUnsavedCommitPromptChanges'
  | 'setSourceControlAiPromptDiscardSignal'
>

/** 설정을 떠나기 전에 저장 안 한 AI 설정과 AI 리소스 편집을 버릴지 묻는다. */
export function useSettingsDiscardGuard(model: SettingsDiscardGuardModel) {
  const {
    closeSettingsPage,
    confirm,
    hasUnsavedAgentResourceChanges,
    hasUnsavedBranchPromptChanges,
    hasUnsavedChatPromptChanges,
    hasUnsavedCommitPromptChanges,
    setAgentResourceDiscardSignal,
    setHasUnsavedAgentResourceChanges,
    setHasUnsavedBranchPromptChanges,
    setHasUnsavedChatPromptChanges,
    setHasUnsavedCommitPromptChanges,
    setSourceControlAiPromptDiscardSignal
  } = model

  const hasUnsavedSourceControlAiPromptChanges =
    hasUnsavedCommitPromptChanges || hasUnsavedBranchPromptChanges || hasUnsavedChatPromptChanges
  const hasUnsavedSettingsChanges =
    hasUnsavedSourceControlAiPromptChanges || hasUnsavedAgentResourceChanges
  // The once-registered close guard reads current dirty state through a ref.
  const hasUnsavedSettingsChangesRef = useRef(hasUnsavedSettingsChanges)
  hasUnsavedSettingsChangesRef.current = hasUnsavedSettingsChanges

  // Ask without clearing drafts because a later close guard may still veto.
  const promptDiscardSourceControlAiPromptChanges = useCallback(
    (signal?: AbortSignal): Promise<boolean> => {
      return confirm({
        signal,
        title: translate(
          'auto.components.settings.Settings.17bdee4ff1',
          'Discard unsaved AI settings?'
        ),
        description: translate(
          'auto.components.settings.Settings.43b68e10f0',
          'You have unsaved AI settings. Leaving will discard them.'
        ),
        confirmLabel: translate('auto.components.settings.Settings.65358016ea', 'Discard'),
        confirmVariant: 'destructive'
      })
    },
    [confirm]
  )

  const promptDiscardAgentResourceChanges = useCallback(
    (signal?: AbortSignal): Promise<boolean> => {
      return confirm({
        signal,
        title: translate(
          'auto.components.settings.Settings.discardAgentResourceTitle',
          'Discard unsaved Agent Resources changes?'
        ),
        description: translate(
          'auto.components.settings.Settings.discardAgentResourceDescription',
          'You have unsaved edits to a project AI resource file. Leaving will discard them.'
        ),
        confirmLabel: translate('auto.components.settings.Settings.65358016ea', 'Discard'),
        confirmVariant: 'destructive'
      })
    },
    [confirm]
  )

  // 두 종류의 초안을 따로 묻되, 하나라도 거절하면 아무것도 버리지 않는다.
  const promptDiscardSettingsChanges = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      if (
        hasUnsavedSourceControlAiPromptChanges &&
        !(await promptDiscardSourceControlAiPromptChanges(signal))
      ) {
        return false
      }
      return !hasUnsavedAgentResourceChanges || promptDiscardAgentResourceChanges(signal)
    },
    [
      hasUnsavedAgentResourceChanges,
      hasUnsavedSourceControlAiPromptChanges,
      promptDiscardAgentResourceChanges,
      promptDiscardSourceControlAiPromptChanges
    ]
  )

  const confirmDiscardSettingsChanges = useCallback(
    async (signal?: AbortSignal): Promise<boolean> => {
      if (!(await promptDiscardSettingsChanges(signal))) {
        return false
      }
      if (hasUnsavedSourceControlAiPromptChanges) {
        setSourceControlAiPromptDiscardSignal((current) => current + 1)
        setHasUnsavedCommitPromptChanges(false)
        setHasUnsavedBranchPromptChanges(false)
        setHasUnsavedChatPromptChanges(false)
      }
      if (hasUnsavedAgentResourceChanges) {
        setAgentResourceDiscardSignal((current) => current + 1)
        setHasUnsavedAgentResourceChanges(false)
      }
      return true
    },
    [
      hasUnsavedAgentResourceChanges,
      hasUnsavedSourceControlAiPromptChanges,
      promptDiscardSettingsChanges,
      setAgentResourceDiscardSignal,
      setHasUnsavedAgentResourceChanges,
      setHasUnsavedBranchPromptChanges,
      setHasUnsavedChatPromptChanges,
      setHasUnsavedCommitPromptChanges,
      setSourceControlAiPromptDiscardSignal
    ]
  )

  // Lets rail navigation outside Settings ask the same discard question before leaving: one registration per
  // mount, always calling the latest committed check so drafts dirtied after mount are still asked about.
  const latestConfirmLeaveRef = useRef(confirmDiscardSettingsChanges)
  useLayoutEffect(() => {
    latestConfirmLeaveRef.current = confirmDiscardSettingsChanges
  })
  useLayoutEffect(
    () => registerSettingsLeaveGuard((signal) => latestConfirmLeaveRef.current(signal)),
    []
  )

  const closeSettingsPageWithPromptGuard = useCallback(async (): Promise<void> => {
    if (!(await confirmDiscardSettingsChanges())) {
      return
    }
    closeSettingsPage()
  }, [closeSettingsPage, confirmDiscardSettingsChanges])

  return {
    hasUnsavedSettingsChangesRef,
    promptDiscardSettingsChanges,
    confirmDiscardSettingsChanges,
    closeSettingsPageWithPromptGuard
  }
}
