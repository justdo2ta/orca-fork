import { MessageSquare } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useOptionalConversationContext } from '@/components/conversation/ConversationProvider'

export function ConversationSidebarEntry(): React.JSX.Element {
  const t = useTranslate()
  const conversation = useOptionalConversationContext()
  const active = useAppStoreFields(
    ['activeView', 'activeWorktreeId', 'activePendingCreationId', 'pendingWorktreeCreations'],
    (s) =>
      s.activeView === 'terminal' &&
      s.activeWorktreeId === null &&
      (s.activePendingCreationId === null ||
        s.pendingWorktreeCreations[s.activePendingCreationId] === undefined)
  )

  return (
    <button
      type="button"
      onClick={() => {
        if (conversation) {
          conversation.showConversations()
          return
        }
        appStoreActions.setActiveWorktree(null)
        appStoreActions.setActiveView('terminal')
      }}
      aria-current={active ? 'page' : undefined}
      data-current={active ? 'true' : undefined}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors',
        active
          ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
          : 'text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8'
      )}
    >
      <MessageSquare
        className={cn('size-4 shrink-0', !active && 'text-worktree-sidebar-foreground/30')}
        aria-hidden
      />
      <span className="flex-1">{t('conversation.navigation', 'AI Chat')}</span>
    </button>
  )
}
