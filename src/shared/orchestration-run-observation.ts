import { z } from 'zod'

const TokenCountSchema = z.number().int().nonnegative()

const ReportedTokenUsageSchema = z.object({
  provenance: z.literal('reported'),
  provider: z.string().trim().min(1).max(80),
  providerSessionId: z.string().trim().min(1).max(512),
  inputTokens: TokenCountSchema.nullable(),
  outputTokens: TokenCountSchema.nullable(),
  cacheReadTokens: TokenCountSchema.nullable(),
  cacheWriteTokens: TokenCountSchema.nullable(),
  reasoningOutputTokens: TokenCountSchema.nullable(),
  totalTokens: TokenCountSchema,
  observedAt: z.string().trim().min(1).max(128)
})

const EstimatedTokenUsageSchema = z
  .object({
    provenance: z.literal('estimated'),
    provider: z.string().trim().min(1).max(80),
    method: z.literal('session-baseline-delta'),
    baselineTotalTokens: TokenCountSchema,
    currentTotalTokens: TokenCountSchema,
    totalTokens: TokenCountSchema,
    observedAt: z.string().trim().min(1).max(128)
  })
  .superRefine((usage, context) => {
    if (
      usage.currentTotalTokens < usage.baselineTotalTokens ||
      usage.totalTokens !== usage.currentTotalTokens - usage.baselineTotalTokens
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['totalTokens'],
        message: 'Estimated usage must equal the non-negative provider session baseline delta.'
      })
    }
  })

const UnavailableTokenUsageSchema = z.object({
  provenance: z.literal('unavailable'),
  reason: z.enum([
    'provider-unsupported',
    'session-not-linked',
    'usage-not-reported',
    'ambiguous-session',
    'host-unverifiable'
  ]),
  observedAt: z.string().trim().min(1).max(128)
})

export const OrchestrationTokenUsageSchema = z.union([
  ReportedTokenUsageSchema,
  EstimatedTokenUsageSchema,
  UnavailableTokenUsageSchema
])
export type OrchestrationTokenUsage = z.infer<typeof OrchestrationTokenUsageSchema>

export const OrchestrationWorkerHostObservationSchema = z.object({
  verdict: z.enum(['live', 'unverifiable', 'exited']),
  observedAt: z.string().trim().min(1).max(128),
  reason: z.string().trim().min(1).max(1_000).nullable()
})
export type OrchestrationWorkerHostObservation = z.infer<
  typeof OrchestrationWorkerHostObservationSchema
>
