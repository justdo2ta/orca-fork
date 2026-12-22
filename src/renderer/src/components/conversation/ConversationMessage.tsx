import CommentMarkdown from '@/components/comment-markdown/CommentMarkdown'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cn } from '@/lib/class-names'
import type { ConversationSession } from '../../../../shared/conversation-types'

export function ConversationMessage({
  message,
  agentLabel
}: {
  message: ConversationSession['messages'][number]
  agentLabel: string
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!message.text) {
    return null
  }
  const isUser = message.role === 'user'
  const author = isUser ? t('conversation.you', 'You') : agentLabel

  return (
    <article
      aria-label={author}
      data-message-role={message.role}
      className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}
    >
      <div className={cn('flex min-w-0 max-w-[85%] flex-col gap-1.5', isUser && 'items-end')}>
        <p className="px-1 text-xs font-medium text-muted-foreground">{author}</p>
        <div
          className={cn(
            'min-w-0 max-w-full rounded-xl border border-border px-4 py-3 text-sm [overflow-wrap:anywhere]',
            isUser
              ? 'rounded-tr-sm bg-muted text-foreground'
              : 'rounded-tl-sm bg-card text-card-foreground'
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.text}</p>
          ) : (
            <CommentMarkdown
              content={message.text}
              variant="document"
              onLinkClick={(event, href) => {
                event.preventDefault()
                if (href) {
                  openAppHttpLink(href, { event })
                }
              }}
            />
          )}
        </div>
      </div>
    </article>
  )
}
