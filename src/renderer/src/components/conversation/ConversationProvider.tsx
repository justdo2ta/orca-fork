import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { createConversationClient } from './conversation-client'
import { useConversation } from './use-conversation'
import type { ConversationApi } from '../../../../shared/conversation-types'

type SidebarMode = 'conversations' | 'projects'
type ConversationHistoryView = { query: string; scrollTop: number }
type ConversationContextValue = {
  ownerKey: string
  historyView: ConversationHistoryView
  api: ConversationApi
  chat: ReturnType<typeof useConversation>
  sidebarMode: SidebarMode
  setSidebarMode: (mode: SidebarMode) => void
  openConversation: (id: string) => Promise<void>
  newConversation: () => void
  showConversations: () => void
}

const ConversationContext = createContext<ConversationContextValue | null>(null)

export function useOptionalConversationContext(): ConversationContextValue | null {
  return useContext(ConversationContext)
}

export function useConversationContext(): ConversationContextValue {
  const context = useOptionalConversationContext()
  if (!context) {
    throw new Error('ConversationProvider is required.')
  }
  return context
}

export function ConversationProvider({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const activeView = useAppStoreKey('activeView')
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const creatingWorkspace = useAppStore(selectWorktreeCreationSurfaceShown)
  // 세션 복원 전에는 활성 작업 공간이 아직 정해지지 않아 대화 홈으로 보면 안 된다.
  const sessionRestored = useAppStoreKey('startupSessionHydrated')
  const sidebarOpen = useAppStoreKey('sidebarOpen')
  const defaultAgent = useAppStoreKey('settings', (settings) => settings?.defaultTuiAgent)
  const profileId = useAppStoreKey('activeOrcaProfileId')
  const environmentId = useAppStoreFields(
    ['settings', 'runtimeEnvironments'],
    (state) =>
      state.settings?.activeRuntimeEnvironmentId?.trim() ||
      (isWebClientLocation() ? state.runtimeEnvironments[0]?.id : null) ||
      null
  )
  const pairingRevision = useAppStoreKey('runtimeEnvironments', (environments) => {
    const environment = environments.find((item) => item.id === environmentId)
    return environment?.pairingRevision ?? environment?.createdAt
  })
  const ownerKey = JSON.stringify([profileId, environmentId, pairingRevision])
  const [historyViews] = useState(() => new Map<string, ConversationHistoryView>())
  const historyView = useMemo(() => {
    let view = historyViews.get(ownerKey)
    if (!view) {
      view = { query: '', scrollTop: 0 }
      historyViews.set(ownerKey, view)
    }
    return view
  }, [historyViews, ownerKey])
  const api = useMemo(
    () => createConversationClient(environmentId, pairingRevision),
    [environmentId, pairingRevision]
  )
  const homeVisible =
    sessionRestored && activeView === 'terminal' && !activeWorktreeId && !creatingWorkspace
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(
    homeVisible ? 'conversations' : 'projects'
  )
  useEffect(() => {
    if (homeVisible) {
      setSidebarMode('conversations')
    } else if (activeView === 'terminal' && (activeWorktreeId || creatingWorkspace)) {
      setSidebarMode('projects')
    }
  }, [homeVisible, activeView, activeWorktreeId, creatingWorkspace])

  const chat = useConversation(api, {
    ownerKey,
    listVisible: sidebarOpen && sidebarMode === 'conversations',
    defaultAgentId: defaultAgent && defaultAgent !== 'blank' ? defaultAgent : null
  })
  const showConversations = useCallback(() => {
    setSidebarMode('conversations')
    appStoreActions.setActiveWorktree(null)
    appStoreActions.setActiveView('terminal')
  }, [])
  const { open: openSession, newConversation: startConversation } = chat
  const openConversation = useCallback(
    async (id: string): Promise<void> => {
      if (await openSession(id)) {
        showConversations()
      }
    },
    [openSession, showConversations]
  )
  const newConversation = useCallback((): void => {
    if (startConversation()) {
      showConversations()
    }
  }, [startConversation, showConversations])
  const value = useMemo(
    () => ({
      ownerKey,
      historyView,
      api,
      chat,
      sidebarMode,
      setSidebarMode,
      openConversation,
      newConversation,
      showConversations
    }),
    [
      ownerKey,
      historyView,
      api,
      chat,
      sidebarMode,
      openConversation,
      newConversation,
      showConversations
    ]
  )
  return <ConversationContext.Provider value={value}>{children}</ConversationContext.Provider>
}
