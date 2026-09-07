import { describe, expect, it, vi } from 'vitest'
import { conversationManagementError } from './conversation-management-error'

vi.mock('@/i18n/i18n', () => ({ translate: (_key: string, fallback: string) => fallback }))

describe('conversation management errors', () => {
  it.each(['delete', 'rename'])(
    'explains the stale main process for missing %s handlers',
    (action) => {
      const error = new Error(
        `Error invoking remote method 'conversation:${action}': Error: No handler registered for 'conversation:${action}'`
      )
      expect(conversationManagementError(error)).toContain('Fully quit Orca and start it again')
      expect(conversationManagementError(error.message)).toContain(
        'Reloading the window is not enough'
      )
    }
  )

  it.each(['Disk failed', 'Host disconnected', "No handler registered for 'other:delete'"])(
    'preserves unrelated errors: %s',
    (message) => {
      expect(conversationManagementError(new Error(message))).toBe(message)
    }
  )
})
