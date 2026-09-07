import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import type { ConversationSummary } from '../../../../shared/conversation-types'
import type { ConversationSessionAction } from './ConversationSessionMenu'

export function ConversationSessionActionDialog({
  action,
  session,
  pending,
  historyError,
  renameConversation,
  deleteConversation,
  onClose
}: {
  action: ConversationSessionAction
  session: ConversationSummary
  pending: boolean
  historyError: string | null
  renameConversation: (id: string, title: string) => Promise<boolean>
  deleteConversation: (id: string) => Promise<boolean>
  onClose: () => void
}): React.JSX.Element {
  const [title, setTitle] = useState(action.session.title)
  const [submitting, setSubmitting] = useState(false)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const submission = useRef(false)
  const rename = action.kind === 'rename'
  const busy = pending || submitting
  const valid = title.trim().length > 0 && title.trim().length <= 80
  const working = session.status === 'working'
  const submit = async (): Promise<void> => {
    if (submission.current || busy || (rename ? !valid : working)) {
      return
    }
    submission.current = true
    setSubmitting(true)
    setFailed(false)
    setError('')
    try {
      const succeeded = rename
        ? await renameConversation(session.id, title.trim())
        : await deleteConversation(session.id)
      if (succeeded) {
        onClose()
      } else {
        setFailed(true)
      }
    } catch (cause) {
      setFailed(true)
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      submission.current = false
      setSubmitting(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) {
          onClose()
        }
      }}
    >
      <DialogContent
        className="sm:max-w-sm"
        showCloseButton={!busy}
        onOpenAutoFocus={(event) => {
          if (rename) {
            event.preventDefault()
            input.current?.focus()
            input.current?.select()
          }
        }}
        onCloseAutoFocus={(event) => {
          if (action.trigger?.isConnected) {
            event.preventDefault()
            action.trigger.focus()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {rename
              ? translate('conversation.renameTitle', 'Rename conversation')
              : translate('conversation.deleteTitle', 'Delete conversation?')}
          </DialogTitle>
          <DialogDescription className="break-words">
            {rename
              ? translate(
                  'conversation.renameDescription',
                  'Use a title between 1 and 80 characters.'
                )
              : translate(
                  'conversation.deleteDescription',
                  'This permanently deletes this conversation and its messages.'
                )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {rename ? (
            <div className="space-y-2">
              <Label htmlFor="conversation-session-title">
                {translate('conversation.sessionTitle', 'Title')}
              </Label>
              <Input
                ref={input}
                id="conversation-session-title"
                value={title}
                maxLength={80}
                disabled={busy}
                aria-invalid={!valid}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          ) : (
            <p className="break-words text-sm font-medium">{session.title}</p>
          )}
          {!rename && session.executionVerdict === 'unverifiable' && (
            <p className="text-xs text-muted-foreground">
              {translate(
                'conversation.deleteUnverifiable',
                'Only the saved record is deleted. This does not confirm that remote work has stopped.'
              )}
            </p>
          )}
          {!rename && working && (
            <p className="text-xs text-muted-foreground">
              {translate(
                'conversation.deleteWorking',
                'Stop the response before deleting this conversation.'
              )}
            </p>
          )}
          {failed && (
            <p role="alert" className="break-words text-sm text-destructive">
              {error ||
                historyError ||
                translate(
                  'conversation.actionFailed',
                  'Could not update this conversation. Try again.'
                )}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              {translate('conversation.cancel', 'Cancel')}
            </Button>
            <Button
              type="submit"
              variant={rename ? 'default' : 'destructive'}
              disabled={busy || (rename ? !valid : working)}
            >
              {rename
                ? translate('conversation.save', 'Save')
                : translate('conversation.delete', 'Delete')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
