import { z } from 'zod'
import { ALL_TUI_AGENTS } from './agent-launch/catalog/tui-agent-display-names'
import type { TuiAgent } from './agent-launch/catalog/tui-agent'

const id = z.string().min(1).max(160)
export const ConversationTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('general') }).strict(),
  z
    .object({ kind: z.literal('project'), projectId: id, setupId: id, workspaceId: id.optional() })
    .strict()
])
export const ConversationCreateSchema = z
  .object({
    clientRequestId: id,
    agentId: z.enum(ALL_TUI_AGENTS as [TuiAgent, ...TuiAgent[]]),
    target: ConversationTargetSchema,
    options: z
      .object({
        modelId: z.string().min(1).max(256).optional(),
        effortId: z.string().min(1).max(64).optional()
      })
      .strict()
  })
  .strict()
export const ConversationSendSchema = z
  .object({
    conversationId: id,
    clientTurnId: id,
    expectedRevision: z.number().int().nonnegative(),
    text: z.string().trim().min(1).max(32_000)
  })
  .strict()
export const ConversationIdSchema = z.object({ id }).strict()
export const ConversationRenameSchema = z
  .object({ id, title: z.string().trim().min(1).max(80) })
  .strict()
export const ConversationStopSchema = z.object({ id, turnId: id }).strict()
export const ConversationQuerySchema = z.object({ query: z.string().max(512) }).strict()
