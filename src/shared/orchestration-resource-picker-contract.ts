import { z } from 'zod'
import { AgentResourceInventoryEntrySchema } from './agent-resource-inventory'

export const OrchestrationResourcePickerParamsSchema = z
  .object({
    scope: z.enum(['global', 'project']),
    projectId: z.string().trim().min(1).max(512).optional(),
    kind: z.enum(['skill', 'mcp']).optional(),
    query: z.string().trim().max(128).optional(),
    refresh: z.boolean().optional(),
    limit: z.number().int().min(1).max(500).default(200)
  })
  .superRefine((params, context) => {
    if (params.scope === 'project' && !params.projectId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['projectId'],
        message: 'projectId is required for project resource searches.'
      })
    }
  })
export type OrchestrationResourcePickerParams = z.infer<
  typeof OrchestrationResourcePickerParamsSchema
>

export const OrchestrationResourcePickerResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    entries: z.array(AgentResourceInventoryEntrySchema).max(500),
    checkedAt: z.string().datetime({ offset: true })
  }),
  z.object({
    status: z.literal('unverifiable'),
    entries: z.tuple([]),
    message: z.string().min(1).max(1_000),
    checkedAt: z.string().datetime({ offset: true })
  })
])
export type OrchestrationResourcePickerResult = z.infer<
  typeof OrchestrationResourcePickerResultSchema
>
