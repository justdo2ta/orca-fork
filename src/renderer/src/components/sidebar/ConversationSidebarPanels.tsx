import { useTranslation } from 'react-i18next'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useOptionalConversationContext } from '@/components/conversation/ConversationProvider'
import { ConversationSessionList } from '@/components/conversation/ConversationSessionList'
import { translate } from '@/i18n/i18n'

const TAB_STYLE =
  'text-xs text-worktree-sidebar-foreground/60 after:bg-worktree-sidebar-ring hover:text-worktree-sidebar-foreground data-[state=active]:text-worktree-sidebar-accent-foreground dark:text-worktree-sidebar-foreground/60 dark:hover:text-worktree-sidebar-foreground dark:data-[state=active]:text-worktree-sidebar-accent-foreground'

export function ConversationSidebarPanels({
  visible,
  children
}: {
  visible: boolean
  children: React.ReactNode
}): React.JSX.Element | null {
  useTranslation()
  const conversation = useOptionalConversationContext()
  if (!conversation) {
    return visible ? <>{children}</> : null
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
          {translate('conversation.sidebarConversations', 'Chats')}
        </TabsTrigger>
        <TabsTrigger value="projects" className={TAB_STYLE}>
          {translate('conversation.sidebarProjects', 'Projects')}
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
      <TabsContent value="projects" className="flex min-h-0 flex-1 flex-col">
        {visible ? children : null}
      </TabsContent>
    </Tabs>
  )
}
