import { saveSelection, type ConversationControllerState } from './conversation-controller-state'
import { conversationManagementError } from './conversation-management-error'

async function manageSession<T>(
  controller: ConversationControllerState,
  request: () => Promise<T>,
  accept: (result: T) => void
): Promise<boolean> {
  const version = controller.begin()
  if (version === null) {
    return false
  }
  controller.historyRequest += 1
  controller.historyLoading = false
  controller.state.historyError = null
  try {
    const result = await request()
    const active = controller.valid(version)
    // 변경 전 목록 응답이 삭제된 기록이나 이전 제목을 되살리지 못하게 한다.
    controller.historyRequest += 1
    controller.historyLoading = false
    controller.state.historyError = null
    accept(result)
    // 호스트 이동 중 완료돼도 원래 호스트의 캐시는 확정된 결과를 보존한다.
    controller.state.onChange?.()
    return active
  } catch (cause) {
    if (controller.valid(version)) {
      controller.state.historyError = conversationManagementError(cause)
    }
    return false
  } finally {
    controller.finish(version)
  }
}

export function renameConversation(
  controller: ConversationControllerState,
  id: string,
  title: string
): Promise<boolean> {
  return manageSession(
    controller,
    async () => {
      if (!controller.api.rename) {
        throw new Error('Restart or update Orca to rename conversations.')
      }
      return controller.api.rename(id, title.trim())
    },
    (session) => {
      controller.state.history = controller.state.history
        .map((row) =>
          row.id === id && row.revision <= session.revision
            ? {
                ...row,
                title: session.title,
                revision: session.revision,
                updatedAt: session.updatedAt
              }
            : row
        )
        .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
      if (
        controller.state.session?.id === id &&
        controller.state.session.revision <= session.revision
      ) {
        controller.accept(session)
      }
    }
  )
}

export function deleteConversation(
  controller: ConversationControllerState,
  id: string
): Promise<boolean> {
  return manageSession(
    controller,
    async () => {
      if (!controller.api.delete) {
        throw new Error('Restart or update Orca to delete conversations.')
      }
      await controller.api.delete(id)
    },
    () => {
      controller.state.history = controller.state.history.filter((row) => row.id !== id)
      controller.state.drafts.delete(id)
      if (controller.state.session?.id === id) {
        controller.state.session = null
        controller.state.error = null
        saveSelection(controller.ownerKey, null)
      }
    }
  )
}
