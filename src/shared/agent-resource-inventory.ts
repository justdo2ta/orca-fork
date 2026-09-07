import { z } from 'zod'
import {
  AgentResourceAvailabilitySchema,
  AgentResourceDescriptorSchema
} from './agent-resource-index'
import { OrchestrationResourceSanitizedSummarySchema } from './orchestration-run-resource-snapshot'

export const AgentResourceInventoryEntrySchema = z
  .object({
    descriptor: AgentResourceDescriptorSchema,
    sanitizedSummary: OrchestrationResourceSanitizedSummarySchema
  })
  .superRefine((entry, context) => {
    const summaryKind = entry.sanitizedSummary.kind
    const matches =
      entry.descriptor.kind === summaryKind ||
      (summaryKind === 'file' && !['skill', 'mcp'].includes(entry.descriptor.kind))
    if (!matches) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sanitizedSummary', 'kind'],
        message: 'Resource summaries must match their descriptor kind.'
      })
    }
  })
export type AgentResourceInventoryEntry = z.infer<typeof AgentResourceInventoryEntrySchema>

export const AgentResourceSourceObservationSchema = z
  .object({
    sourceHint: z.string().trim().min(1).max(512),
    kind: z.enum(['skill', 'mcp']),
    scope: z.enum(['global', 'project']),
    projectId: z.string().trim().min(1).max(512).nullable(),
    executionHostId: z.string().trim().min(1).max(512),
    providers: z.array(z.string().trim().min(1).max(128)).min(1).max(30),
    availability: AgentResourceAvailabilitySchema,
    checkedAt: z.string().datetime({ offset: true })
  })
  .superRefine((source, context) => {
    const projectMatchesScope =
      (source.scope === 'global' && source.projectId === null) ||
      (source.scope === 'project' && source.projectId !== null)
    if (!projectMatchesScope) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['projectId'],
        message: 'projectId must be present only for project-scoped sources.'
      })
    }
  })
export type AgentResourceSourceObservation = z.infer<typeof AgentResourceSourceObservationSchema>

export const AgentResourceInventorySchema = z.object({
  entries: z.array(AgentResourceInventoryEntrySchema).max(20_000),
  sources: z.array(AgentResourceSourceObservationSchema).max(5_000),
  checkedAt: z.string().datetime({ offset: true })
})
export type AgentResourceInventory = z.infer<typeof AgentResourceInventorySchema>
