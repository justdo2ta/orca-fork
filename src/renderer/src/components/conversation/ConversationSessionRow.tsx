import { AlertCircle, Loader2, Square } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { useTranslate } from '@/i18n/use-translate'
import { ConversationSessionMenu, type ConversationSessionAction } from './ConversationSessionMenu'
import type { ConversationSummary } from '../../../../shared/conversation-types'

export function ConversationSessionRow({
  session,
  selected,
  disabled,
  onSelect,
  onAction
}: {
  session: ConversationSummary
  selected: boolean
  disabled: boolean
  onSelect: (id: string) => void
  onAction: (action: ConversationSessionAction) => void
}): React.JSX.Element {
  const t = useTranslate()
  const agent = getAgentCatalog().find((candidate) => candidate.id === session.agentId)
  const target =
    session.target.kind === 'general' ? t('conversation.general', 'General') : session.targetLabel
  let status: { icon: typeof AlertCircle; label: string; spinning?: boolean } | undefined
  if (session.executionVerdict === 'unverifiable') {
    status = {
      icon: AlertCircle,
      label: t('conversation.historyStateUnknown', 'State unavailable')
    }
  } else if (session.status === 'working') {
    status = {
      icon: Loader2,
      label: t('conversation.historyResponding', 'Responding'),
      spinning: true
    }
  } else if (session.status === 'failed') {
    status = {
      icon: AlertCircle,
      label: t('conversation.historyFailed', 'Response failed')
    }
  } else if (session.status === 'stopped') {
    status = { icon: Square, label: t('conversation.historyStopped', 'Stopped') }
  }
  const StatusIcon = status?.icon
  return (
    <Tooltip>
      <ConversationSessionMenu session={session} disabled={disabled} onAction={onAction}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-current={selected ? 'page' : undefined}
            disabled={disabled}
            data-conversation-id={session.id}
            onClick={() => onSelect(session.id)}
            className={cn(
              'flex w-full min-w-0 flex-col gap-1 rounded-md border-l-2 px-2 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-worktree-sidebar-ring disabled:opacity-50',
              selected
                ? 'border-worktree-sidebar-ring bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                : 'border-transparent text-worktree-sidebar-foreground hover:bg-worktree-sidebar-foreground/8'
            )}
          >
            <span className="w-full truncate text-sm font-medium">{session.title}</span>
            <span className="w-full truncate text-xs text-worktree-sidebar-foreground/60">
              {agent?.label ?? session.agentId} · {target}
            </span>
            {status && StatusIcon && (
              <span className="flex max-w-full items-center gap-1 text-xs text-worktree-sidebar-foreground/60">
                <StatusIcon
                  aria-hidden
                  className={cn('size-3 shrink-0', status.spinning && 'animate-spin')}
                />
                <span className="truncate">{status.label}</span>
              </span>
            )}
          </button>
        </TooltipTrigger>
      </ConversationSessionMenu>
      <TooltipContent side="right" className="max-w-xs break-words">
        {session.title}
      </TooltipContent>
    </Tooltip>
  )
}
