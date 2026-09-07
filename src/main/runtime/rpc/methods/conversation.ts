import { defineMethod, type RpcMethod } from '../core'
import {
  ConversationTargetSchema,
  ConversationCreateSchema,
  ConversationSendSchema,
  ConversationIdSchema,
  ConversationStopSchema,
  ConversationQuerySchema
} from '../../../../shared/conversation-schemas'

export const CONVERSATION_METHODS: RpcMethod[] = [
  defineMethod({
    name: 'conversation.capabilities',
    params: ConversationTargetSchema,
    handler: (params, { runtime }) => runtime.getConversationService().capabilities(params)
  }),
  defineMethod({
    name: 'conversation.projects',
    params: ConversationQuerySchema,
    handler: (params, { runtime }) => runtime.getConversationService().projects(params.query)
  }),
  defineMethod({
    name: 'conversation.list',
    params: null,
    handler: (_params, { runtime }) => runtime.getConversationService().list()
  }),
  defineMethod({
    name: 'conversation.get',
    params: ConversationIdSchema,
    handler: (params, { runtime }) => runtime.getConversationService().get(params.id)
  }),
  defineMethod({
    name: 'conversation.create',
    params: ConversationCreateSchema,
    handler: (params, { runtime }) => runtime.getConversationService().create(params)
  }),
  defineMethod({
    name: 'conversation.send',
    params: ConversationSendSchema,
    handler: (params, { runtime }) => runtime.getConversationService().send(params)
  }),
  defineMethod({
    name: 'conversation.stop',
    params: ConversationStopSchema,
    handler: (params, { runtime }) =>
      runtime.getConversationService().stop(params.id, params.turnId)
  })
]
