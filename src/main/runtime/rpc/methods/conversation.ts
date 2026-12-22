import { runtimeConversations } from '../../../conversations/runtime-conversations'
import { defineMethod } from '../core'
import {
  ConversationTargetSchema,
  ConversationCreateSchema,
  ConversationSendSchema,
  ConversationIdSchema,
  ConversationStopSchema,
  ConversationQuerySchema,
  ConversationRenameSchema
} from '../../../../shared/conversation-schemas'

export const CONVERSATION_METHODS = [
  defineMethod({
    name: 'conversation.capabilities',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationTargetSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).capabilities(params)
  }),
  defineMethod({
    name: 'conversation.projects',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationQuerySchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).projects(params.query)
  }),
  defineMethod({
    name: 'conversation.list',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: (_params, { runtime }) => runtimeConversations(runtime).list()
  }),
  defineMethod({
    name: 'conversation.get',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationIdSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).get(params.id)
  }),
  defineMethod({
    name: 'conversation.rename',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationRenameSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).rename(params.id, params.title)
  }),
  defineMethod({
    name: 'conversation.delete',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationIdSchema,
    handler: async (params, { runtime }) => {
      await runtimeConversations(runtime).delete(params.id)
      return null
    }
  }),
  defineMethod({
    name: 'conversation.create',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationCreateSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).create(params)
  }),
  defineMethod({
    name: 'conversation.send',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationSendSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).send(params)
  }),
  defineMethod({
    name: 'conversation.stop',
    permission: 'workspace',
    share: 'not-shared',
    params: ConversationStopSchema,
    handler: (params, { runtime }) => runtimeConversations(runtime).stop(params.id, params.turnId)
  })
] as const
