import { useTeamComposerSend } from '@/components/agent-teams/useTeamComposerSend'
import type { NativeChatComposerProps } from '../native-chat-composer-types'
import { useNativeChatPtyComposerSend } from './use-native-chat-pty-composer-send'

type PtyComposerSendArgs = Parameters<typeof useNativeChatPtyComposerSend>[0]

/** 팀을 부르는 초안은 팀 실행으로, 나머지는 터미널로 보낸다. 재전송은 이미 터미널로 갔던 글이라 팀을 거치지 않는다. */
export function usePtyOrTeamComposerSend({
  launchSeed,
  onTeamInvoke,
  ...args
}: Omit<PtyComposerSendArgs, 'launchDraft' | 'launchDraftResolved'> &
  Pick<NativeChatComposerProps, 'launchSeed' | 'onTeamInvoke'>) {
  const resendPty = useNativeChatPtyComposerSend({
    ...args,
    launchDraft: launchSeed?.launchDraft,
    launchDraftResolved: launchSeed?.launchDraftResolved === true
  })
  const sendPty = useTeamComposerSend(
    resendPty,
    onTeamInvoke,
    {
      paneKey: args.draftScopeKey,
      targetPtyId: args.resolveTarget()?.ptyId ?? null,
      draft: args.draft,
      disabled: args.disabled || args.isDispatchingSessionOption,
      hasAttachments: args.imageAttachments.length > 0
    },
    args.setDraft
  )
  return { sendPty, resendPty }
}
