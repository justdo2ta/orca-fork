import { MessageSquare } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { useOptionalConversationContext } from '@/components/conversation/ConversationProvider'

export function ConversationSidebarEntry(): React.JSX.Element {
  const conversation = useOptionalConversationContext()
  const setActiveWorktree = useAppStore((s) => s.setActiveWorktree)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const active = useAppStore(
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
        setActiveWorktree(null)
        setActiveView('terminal')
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
      <span className="flex-1">{translate('conversation.navigation', 'AI Chat')}</span>
    </button>
  )
}
