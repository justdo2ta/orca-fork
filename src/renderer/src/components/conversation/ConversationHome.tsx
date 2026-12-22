import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Loader2, MessageSquare, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { ConversationAgentPicker } from './ConversationAgentPicker'
import { ConversationProjectPicker } from './ConversationProjectPicker'
import { ConversationMessage } from './ConversationMessage'
import { useConversation } from './use-conversation'
import { useOptionalConversationContext } from './ConversationProvider'
import type {
  ConversationApi,
  ConversationAgentCapability,
  ConversationTarget
} from '../../../../shared/conversation-types'

type ConversationHomeProps = { footer?: React.ReactNode; api?: ConversationApi }

export function ConversationHome({ footer, api }: ConversationHomeProps): React.JSX.Element {
  const shared = useOptionalConversationContext()
  if (shared) {
    return <ConversationHomeContent footer={footer} api={shared.api} chat={shared.chat} />
  }
  if (!api) {
    throw new Error('A conversation provider or API is required.')
  }
  return <StandaloneConversationHome footer={footer} api={api} />
}

function StandaloneConversationHome({
  footer,
  api
}: {
  footer?: React.ReactNode
  api: ConversationApi
}): React.JSX.Element {
  const defaultAgent = useAppStoreKey('settings', (settings) => settings?.defaultTuiAgent)
  const chat = useConversation(api, {
    defaultAgentId: defaultAgent && defaultAgent !== 'blank' ? defaultAgent : null
  })
  return <ConversationHomeContent footer={footer} api={api} chat={chat} />
}

function ConversationHomeContent({
  footer,
  api,
  chat
}: {
  footer?: React.ReactNode
  api: ConversationApi
  chat: ReturnType<typeof useConversation>
}): React.JSX.Element {
  const t = useTranslate()
  const { agentId, options, project } = chat.draftSelection
  const [agents, setAgents] = useState<ConversationAgentCapability[]>([])
  const [capabilityError, setCapabilityError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [capabilityAttempt, setCapabilityAttempt] = useState(0)
  const composing = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const target = useMemo<ConversationTarget>(
    () =>
      chat.session?.target ??
      (project
        ? {
            kind: 'project',
            projectId: project.projectId,
            setupId: project.setupId,
            workspaceId: project.workspaceId
          }
        : { kind: 'general' }),
    [chat.session?.target, project]
  )
  const effectiveAgent = chat.session?.agentId ?? agentId
  const effectiveOptions = chat.session?.options ?? options
  const capability = agents.find((agent) => agent.id === effectiveAgent)
  const working = chat.session?.status === 'working'
  const unverifiable = chat.session?.executionVerdict === 'unverifiable'
  const locked = chat.pending || Boolean(chat.session)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setAgents([])
    setCapabilityError(null)
    void api
      .capabilities(target)
      .then((result) => {
        if (!cancelled) {
          setAgents(result)
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setCapabilityError(cause instanceof Error ? cause.message : String(cause))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [api, target, capabilityAttempt])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat.session?.messages.length, working])

  const send = (): void => {
    if (!effectiveAgent || !capability?.supported || loading || composing.current || unverifiable) {
      return
    }
    void chat.send({ agentId: effectiveAgent, target, options: effectiveOptions })
  }
  const error = chat.error ?? chat.session?.error ?? capabilityError

  return (
    <section
      className="app-wallpaper-background-surface flex h-full min-h-0 w-full flex-col rounded-xl border border-border/70 shadow-xs"
      aria-label={t('conversation.home', 'Home conversations')}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <MessageSquare className="size-4 text-muted-foreground" />
        <h1 className="min-w-0 truncate text-sm font-medium" title={chat.session?.title}>
          {chat.session?.title ?? t('conversation.new', 'New chat')}
        </h1>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto w-full max-w-3xl space-y-6">
          {!chat.session?.messages.length && (
            <div className="space-y-2 py-8">
              <h2 className="text-xl font-semibold">
                {t('conversation.greeting', 'What would you like to ask?')}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t(
                  'conversation.intro',
                  'Ask a general question, or connect a project to ask about its code and documents.'
                )}
              </p>
            </div>
          )}
          {chat.session?.messages.map((message) => (
            <ConversationMessage
              key={message.id}
              message={message}
              agentLabel={capability?.label ?? effectiveAgent ?? ''}
            />
          ))}
          {chat.session?.citations.length ? (
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>{t('conversation.sources', 'Project sources')}</p>
              {chat.session.citations.map((citation) => (
                <p key={`${citation.path}:${citation.startLine}`} className="break-all font-mono">
                  {citation.path}:{citation.startLine}–{citation.endLine}
                </p>
              ))}
            </div>
          ) : null}
          {chat.session?.contextTruncated && (
            <p className="text-xs text-muted-foreground">
              {t('conversation.truncated', 'Project context was shortened to fit the size limit.')}
            </p>
          )}
          {chat.session?.historyTruncated && (
            <p className="text-xs text-muted-foreground">
              {t(
                'conversation.historyTruncated',
                'Earlier messages were omitted from the agent context. The full conversation remains in your history.'
              )}
            </p>
          )}
          <div ref={bottom} />
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl shrink-0 space-y-2 px-4 pb-4">
        <div className="min-h-5 text-xs text-muted-foreground" role="status" aria-live="polite">
          {working ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-3.5 animate-spin" />
              {t('conversation.responding', 'Agent is responding…')}
            </span>
          ) : chat.session?.status === 'stopped' ? (
            t('conversation.stopped', 'Response stopped.')
          ) : loading ? (
            t('conversation.loadingAgents', 'Checking available agents…')
          ) : null}
        </div>
        {error && (
          <p role="alert" className="break-words text-xs text-destructive">
            {error}
          </p>
        )}
        {unverifiable && (
          <p className="text-xs text-muted-foreground">
            {t(
              'conversation.unverifiable',
              'Cannot verify the execution state. Start a new chat to ask another question.'
            )}
          </p>
        )}
        {!loading && !capability?.supported && (
          <Button
            variant="link"
            size="xs"
            onClick={() => {
              chat.reload()
              setCapabilityAttempt((value) => value + 1)
            }}
          >
            {t('conversation.refreshAgents', 'Refresh agents')}
          </Button>
        )}
        {!loading && !capability?.supported && !capabilityError && (
          <p className="text-xs text-muted-foreground">
            {capability?.reason ??
              t('conversation.chooseAgent', 'Choose a configured agent to start.')}{' '}
            <Button
              size="xs"
              variant="link"
              onClick={() => {
                appStoreActions.openSettingsPage()
                appStoreActions.openSettingsTarget({ pane: 'agents', repoId: null })
              }}
            >
              {t('conversation.agentSettings', 'Agent settings')}
            </Button>
          </p>
        )}
        <div className="rounded-lg border border-border bg-card p-3 text-card-foreground">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <ConversationAgentPicker
              agents={agents}
              agentId={effectiveAgent}
              options={effectiveOptions}
              disabled={locked || loading}
              onAgent={(id) => {
                chat.setDraftSelection((current) => ({ ...current, agentId: id, options: {} }))
              }}
              onOptions={(next) =>
                chat.setDraftSelection((current) => ({ ...current, options: next }))
              }
            />
            <ConversationProjectPicker
              api={api}
              label={chat.session?.targetLabel}
              selected={project}
              disabled={locked}
              onSelect={(next) =>
                chat.setDraftSelection((current) => ({ ...current, project: next }))
              }
            />
          </div>
          {chat.session ? (
            <p className="mb-2 break-all text-xs text-muted-foreground">
              {chat.session.targetLabel} ·{' '}
              {t(
                'conversation.fixedContext',
                'Start a new chat to change agent, options or project.'
              )}
            </p>
          ) : (
            project && (
              <p className="mb-2 break-all text-xs text-muted-foreground">
                {project.hostLabel} · {project.path}
              </p>
            )
          )}
          <textarea
            ref={input}
            value={chat.draft}
            onChange={(event) => chat.setDraft(event.target.value)}
            rows={3}
            aria-label={t('conversation.question', 'Question')}
            placeholder={t('conversation.placeholder', 'Ask a question…')}
            className="scrollbar-sleek max-h-48 min-h-20 w-full resize-y bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            onCompositionStart={() => {
              composing.current = true
            }}
            onCompositionEnd={() => {
              composing.current = false
            }}
            onKeyDown={(event) => {
              if (
                event.key !== 'Enter' ||
                event.shiftKey ||
                event.nativeEvent.isComposing ||
                composing.current ||
                event.keyCode === 229
              ) {
                return
              }
              event.preventDefault()
              send()
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {t('conversation.enterHint', 'Enter to send · Shift+Enter for a new line')}
            </span>
            {working ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={chat.pending}
                onClick={() => void chat.stop()}
              >
                <Square />
                {t('conversation.stop', 'Stop')}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={
                  chat.pending ||
                  loading ||
                  unverifiable ||
                  !capability?.supported ||
                  !chat.draft.trim()
                }
                onClick={send}
              >
                <ArrowUp />
                {t('conversation.send', 'Send')}
              </Button>
            )}
          </div>
        </div>
        {footer}
      </div>
    </section>
  )
}
