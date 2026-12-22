import { ipcMain } from 'electron'
import { runtimeConversations } from '../conversations/runtime-conversations'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  ConversationTargetSchema,
  ConversationCreateSchema,
  ConversationSendSchema,
  ConversationIdSchema,
  ConversationStopSchema,
  ConversationQuerySchema,
  ConversationRenameSchema
} from '../../shared/conversation-schemas'

export function registerConversationHandlers(runtime: OrcaRuntimeService): void {
  ipcMain.handle('conversation:capabilities', (_event, target) =>
    runtimeConversations(runtime).capabilities(ConversationTargetSchema.parse(target))
  )
  ipcMain.handle('conversation:projects', (_event, args) =>
    runtimeConversations(runtime).projects(ConversationQuerySchema.parse(args).query)
  )
  ipcMain.handle('conversation:list', () => runtimeConversations(runtime).list())
  ipcMain.handle('conversation:get', (_event, args) =>
    runtimeConversations(runtime).get(ConversationIdSchema.parse(args).id)
  )
  ipcMain.handle('conversation:rename', (_event, args) => {
    const parsed = ConversationRenameSchema.parse(args)
    return runtimeConversations(runtime).rename(parsed.id, parsed.title)
  })
  ipcMain.handle('conversation:delete', (_event, args) =>
    runtimeConversations(runtime).delete(ConversationIdSchema.parse(args).id)
  )
  ipcMain.handle('conversation:create', (_event, args) =>
    runtimeConversations(runtime).create(ConversationCreateSchema.parse(args))
  )
  ipcMain.handle('conversation:send', (_event, args) =>
    runtimeConversations(runtime).send(ConversationSendSchema.parse(args))
  )
  ipcMain.handle('conversation:stop', (_event, args) => {
    const parsed = ConversationStopSchema.parse(args)
    return runtimeConversations(runtime).stop(parsed.id, parsed.turnId)
  })
}
