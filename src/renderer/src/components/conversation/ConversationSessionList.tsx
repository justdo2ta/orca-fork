import { useLayoutEffect, useRef, useState } from 'react'
import { Loader2, Plus, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { useConversationContext } from './ConversationProvider'
import { ConversationSessionActionDialog } from './ConversationSessionActionDialog'
import type { ConversationSessionAction } from './ConversationSessionMenu'
import { ConversationSessionRow } from './ConversationSessionRow'
import { filterConversationHistory, groupConversationHistory } from './conversation-history-groups'

export function ConversationSessionList({
  visible = true
}: {
  visible?: boolean
}): React.JSX.Element {
  useTranslation()
  const { chat, historyView, openConversation, newConversation } = useConversationContext()
  const [action, setAction] = useState<ConversationSessionAction | null>(null)
  const actionSession = action
    ? chat.history.find((session) => session.id === action.session.id)
    : undefined
  const [query, updateQuery] = useState(historyView.query)
  const scrollRef = useRef<HTMLDivElement>(null)
  const setQuery = (value: string): void => {
    historyView.query = value
    historyView.scrollTop = 0
    updateQuery(value)
  }
  useLayoutEffect(() => {
    if (visible && scrollRef.current) {
      scrollRef.current.scrollTop = historyView.scrollTop
    }
  }, [historyView, visible, query])
  const matching = filterConversationHistory(
    chat.history,
    query,
    translate('conversation.general', 'General')
  )
  const groups = query.trim()
    ? [{ key: 'search', sessions: matching }]
    : groupConversationHistory(matching, new Date())
  const labels: Record<string, string> = {
    today: translate('conversation.historyToday', 'Today'),
    yesterday: translate('conversation.historyYesterday', 'Yesterday'),
    week: translate('conversation.historyWeek', 'Last 7 days'),
    earlier: translate('conversation.historyEarlier', 'Earlier')
  }
  return (
    <section
      aria-label={translate('conversation.history', 'Recent conversations')}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 flex-col gap-2 px-2 py-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={chat.pending}
          onClick={newConversation}
          className="justify-start border-worktree-sidebar-border bg-worktree-sidebar text-worktree-sidebar-foreground hover:bg-worktree-sidebar-accent hover:text-worktree-sidebar-accent-foreground dark:border-worktree-sidebar-border dark:bg-worktree-sidebar dark:hover:bg-worktree-sidebar-accent"
        >
          <Plus aria-hidden className="size-4" />
          {translate('conversation.new', 'New chat')}
        </Button>
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-2.5 left-2 size-3.5 text-worktree-sidebar-foreground/50"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={translate(
              'conversation.searchHistory',
              'Search conversation titles or projects'
            )}
            placeholder={translate(
              'conversation.searchHistoryPlaceholder',
              'Search conversations…'
            )}
            className="h-8 border-worktree-sidebar-border pl-7 text-xs text-worktree-sidebar-foreground placeholder:text-worktree-sidebar-foreground/50 focus-visible:border-worktree-sidebar-ring focus-visible:ring-worktree-sidebar-ring/50 dark:bg-transparent"
          />
        </div>
      </div>
      {chat.historyError && (
        <div role="alert" className="px-3 py-2 text-xs text-worktree-sidebar-foreground">
          <p>{translate('conversation.historyLoadFailed', 'Could not load conversations.')}</p>
          <p className="mt-1 break-words text-worktree-sidebar-foreground/60">
            {chat.historyError}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => void chat.reload()}>
            {translate('conversation.historyRefresh', 'Refresh list')}
          </Button>
        </div>
      )}
      <div
        ref={scrollRef}
        onScroll={(event) => {
          if (visible) {
            historyView.scrollTop = event.currentTarget.scrollTop
          }
        }}
        className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-2 pb-2"
        aria-busy={chat.historyLoading}
      >
        {chat.historyLoading && chat.history.length === 0 ? (
          <p
            role="status"
            className="flex items-center gap-2 px-1 py-3 text-xs text-worktree-sidebar-foreground/60"
          >
            <Loader2 aria-hidden className="size-3 animate-spin" />
            {translate('conversation.historyLoading', 'Loading conversations…')}
          </p>
        ) : matching.length === 0 && !chat.historyError ? (
          <div className="px-1 py-3 text-xs text-worktree-sidebar-foreground/60">
            <p>
              {query.trim()
                ? translate('conversation.historyNoMatches', 'No matching conversations.')
                : translate('conversation.historyEmpty', 'No conversations yet.')}
            </p>
            {query.trim() && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setQuery('')}>
                {translate('conversation.historyClearSearch', 'Clear search')}
              </Button>
            )}
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.key} className="mb-2">
              {group.key !== 'search' && (
                <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-worktree-sidebar-foreground/50">
                  {labels[group.key]}
                </h3>
              )}
              <div className="flex flex-col gap-0.5">
                {group.sessions.map((session) => (
                  <ConversationSessionRow
                    key={session.id}
                    session={session}
                    selected={chat.session?.id === session.id}
                    disabled={chat.pending}
                    onSelect={(id) => void openConversation(id)}
                    onAction={setAction}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
      {action && actionSession && (
        <ConversationSessionActionDialog
          key={`${action.kind}:${action.session.id}`}
          action={action}
          session={actionSession}
          pending={chat.pending}
          historyError={chat.historyError}
          renameConversation={chat.renameConversation}
          deleteConversation={chat.deleteConversation}
          onClose={() => setAction(null)}
        />
      )}
    </section>
  )
}
