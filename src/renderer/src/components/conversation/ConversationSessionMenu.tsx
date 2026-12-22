import { useRef, type ReactElement } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { ConversationSummary } from '../../../../shared/conversation-types'

export type ConversationSessionAction = {
  kind: 'rename' | 'delete'
  session: ConversationSummary
  trigger: HTMLElement | null
}

export function ConversationSessionMenu({
  session,
  disabled,
  onAction,
  children
}: {
  session: ConversationSummary
  disabled: boolean
  onAction: (action: ConversationSessionAction) => void
  children: ReactElement
}): React.JSX.Element {
  const t = useTranslate()
  const trigger = useRef<HTMLSpanElement>(null)
  const openingDialog = useRef(false)
  const working = session.status === 'working'
  const choose = (kind: ConversationSessionAction['kind']): void => {
    openingDialog.current = true
    onAction({ kind, session, trigger: trigger.current })
  }
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) {
          openingDialog.current = false
        }
      }}
    >
      <ContextMenuTrigger
        ref={trigger}
        asChild
        disabled={disabled}
        onKeyDown={(event) => {
          if (
            disabled ||
            (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))
          ) {
            return
          }
          event.preventDefault()
          const bounds = event.currentTarget.getBoundingClientRect()
          // 키보드 호출도 Radix의 동일한 메뉴 동작을 사용한다.
          event.currentTarget.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: bounds.left,
              clientY: bounds.bottom
            })
          )
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent
        onCloseAutoFocus={(event) => {
          if (openingDialog.current) {
            event.preventDefault()
          }
        }}
      >
        <ContextMenuItem disabled={disabled} onSelect={() => choose('rename')}>
          <Pencil aria-hidden />
          {t('conversation.rename', 'Rename')}
        </ContextMenuItem>
        <ContextMenuItem
          disabled={disabled || working}
          variant="destructive"
          onSelect={() => choose('delete')}
        >
          <Trash2 aria-hidden />
          {t('conversation.delete', 'Delete')}
        </ContextMenuItem>
        {working && (
          <p className="max-w-xs px-2 py-1 text-xs text-muted-foreground">
            {t(
              'conversation.deleteWorking',
              'Stop the response before deleting this conversation.'
            )}
          </p>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
