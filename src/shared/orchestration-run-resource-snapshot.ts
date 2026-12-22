import { z } from 'zod'
import {
  AgentResourceAvailabilitySchema,
  AgentResourceContentHashSchema,
  AgentResourceKindSchema,
  AgentResourceRelativePathSchema
} from './agent-resource-index'
import { maskMcpSecretText } from './mcp/configuration/mcp-server-inspection'

const SafeLabelSchema = secretSafeString(512)
const SafeNameSchema = secretSafeString(256)

export const OrchestrationResourceSanitizedSummarySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('skill'),
    name: SafeLabelSchema,
    provider: secretSafeString(128),
    sourceHint: secretSafeString(512).optional()
  }),
  z.object({
    kind: z.literal('mcp'),
    serverName: SafeLabelSchema,
    transport: z.enum(['stdio', 'http', 'unknown']),
    status: z.enum(['enabled', 'disabled', 'invalid', 'unverifiable']),
    envKeys: z.array(SafeNameSchema).max(200),
    toolNames: z.array(secretSafeString(512)).max(2_000),
    capabilities: z.array(secretSafeString(512)).max(200)
  }),
  z.object({
    kind: z.literal('file'),
    resourceKind: AgentResourceKindSchema.exclude(['skill', 'mcp']),
    displayName: SafeLabelSchema,
    relativePath: AgentResourceRelativePathSchema,
    provider: secretSafeString(128).nullable()
  })
])
export type OrchestrationResourceSanitizedSummary = z.infer<
  typeof OrchestrationResourceSanitizedSummarySchema
>

const SnapshotFields = {
  stageId: z.string().trim().min(1).max(80),
  bindingId: z.string().trim().min(1).max(80),
  resourceId: secretSafeString(1_024),
  executionHostId: z.string().trim().min(1).max(512),
  contentHash: AgentResourceContentHashSchema.nullable(),
  sanitizedSummary: OrchestrationResourceSanitizedSummarySchema,
  availability: AgentResourceAvailabilitySchema,
  checkedAt: z.string().datetime({ offset: true })
} as const

export const OrchestrationRunResourceSnapshotInputSchema = z.object(SnapshotFields)
export type OrchestrationRunResourceSnapshotInput = z.infer<
  typeof OrchestrationRunResourceSnapshotInputSchema
>

export const OrchestrationRunResourceSnapshotSchema = z.object({
  runId: z.string().trim().min(1).max(512),
  ...SnapshotFields
})
export type OrchestrationRunResourceSnapshot = z.infer<
  typeof OrchestrationRunResourceSnapshotSchema
>

export const OrchestrationRunResourceObservationSchema = z.object({
  stageId: SnapshotFields.stageId,
  bindingId: SnapshotFields.bindingId,
  resourceId: SnapshotFields.resourceId,
  executionHostId: SnapshotFields.executionHostId,
  contentHash: SnapshotFields.contentHash,
  availability: SnapshotFields.availability,
  checkedAt: SnapshotFields.checkedAt
})
export type OrchestrationRunResourceObservation = z.infer<
  typeof OrchestrationRunResourceObservationSchema
>

function secretSafeString(maxLength: number): z.ZodString {
  return z
    .string()
    .trim()
    .min(1)
    .max(maxLength)
    .refine((value) => maskMcpSecretText(value) === value, 'Known secret patterns are not allowed.')
}
