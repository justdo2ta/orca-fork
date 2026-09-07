import { ipcMain } from 'electron'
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
    runtime.getConversationService().capabilities(ConversationTargetSchema.parse(target))
  )
  ipcMain.handle('conversation:projects', (_event, args) =>
    runtime.getConversationService().projects(ConversationQuerySchema.parse(args).query)
  )
  ipcMain.handle('conversation:list', () => runtime.getConversationService().list())
  ipcMain.handle('conversation:get', (_event, args) =>
    runtime.getConversationService().get(ConversationIdSchema.parse(args).id)
  )
  ipcMain.handle('conversation:rename', (_event, args) => {
    const parsed = ConversationRenameSchema.parse(args)
    return runtime.getConversationService().rename(parsed.id, parsed.title)
  })
  ipcMain.handle('conversation:delete', (_event, args) =>
    runtime.getConversationService().delete(ConversationIdSchema.parse(args).id)
  )
  ipcMain.handle('conversation:create', (_event, args) =>
    runtime.getConversationService().create(ConversationCreateSchema.parse(args))
  )
  ipcMain.handle('conversation:send', (_event, args) =>
    runtime.getConversationService().send(ConversationSendSchema.parse(args))
  )
  ipcMain.handle('conversation:stop', (_event, args) => {
    const parsed = ConversationStopSchema.parse(args)
    return runtime.getConversationService().stop(parsed.id, parsed.turnId)
  })
}
