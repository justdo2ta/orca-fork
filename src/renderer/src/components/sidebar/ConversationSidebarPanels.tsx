import { useTranslation } from 'react-i18next'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useOptionalConversationContext } from '@/components/conversation/ConversationProvider'
import { ConversationSessionList } from '@/components/conversation/ConversationSessionList'
import { useTranslate } from '@/i18n/use-translate'

const TAB_STYLE =
  'text-xs text-worktree-sidebar-foreground/60 after:bg-worktree-sidebar-ring hover:text-worktree-sidebar-foreground data-[state=active]:text-worktree-sidebar-accent-foreground dark:text-worktree-sidebar-foreground/60 dark:hover:text-worktree-sidebar-foreground dark:data-[state=active]:text-worktree-sidebar-accent-foreground'

export function ConversationSidebarPanels({
  visible,
  children
}: {
  visible: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  useTranslation()
  const conversation = useOptionalConversationContext()
  if (!conversation) {
    return <>{children}</>
  }
  return (
    <Tabs
      value={conversation.sidebarMode}
      onValueChange={(value) =>
        conversation.setSidebarMode(value === 'conversations' ? 'conversations' : 'projects')
      }
      className={visible ? 'min-h-0 flex-1 gap-0' : 'hidden'}
    >
      <TabsList
        variant="line"
        className="mx-2 mb-1 w-auto shrink-0 border-b border-worktree-sidebar-border"
      >
        <TabsTrigger value="conversations" className={TAB_STYLE}>
          {t('conversation.sidebarConversations', 'Chats')}
        </TabsTrigger>
        <TabsTrigger value="projects" className={TAB_STYLE}>
          {t('conversation.sidebarProjects', 'Projects')}
        </TabsTrigger>
      </TabsList>
      <TabsContent
        value="conversations"
        forceMount
        className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
      >
        <ConversationSessionList
          key={conversation.ownerKey}
          visible={visible && conversation.sidebarMode === 'conversations'}
        />
      </TabsContent>
      {/* 스레드 목록은 사이드바를 접어도 기록을 유지해야 하므로 무엇을 마운트할지는 호출한 쪽이 정한다. */}
      <TabsContent
        value="projects"
        forceMount
        className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
      >
        {children}
      </TabsContent>
    </Tabs>
  )
}
