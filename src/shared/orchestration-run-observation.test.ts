import { describe, expect, it } from 'vitest'
import {
  OrchestrationTokenUsageSchema,
  OrchestrationWorkerHostObservationSchema
} from './orchestration-run-observation'

describe('orchestration run observation contracts', () => {
  it('distinguishes reported, estimated, and unavailable token provenance', () => {
    expect(
      OrchestrationTokenUsageSchema.parse({
        provenance: 'reported',
        provider: 'claude',
        providerSessionId: 'session-1',
        inputTokens: 10,
        outputTokens: 5,
        cacheReadTokens: null,
        cacheWriteTokens: null,
        reasoningOutputTokens: null,
        totalTokens: 15,
        observedAt: '2026-08-25T00:00:00.000Z'
      }).provenance
    ).toBe('reported')
    expect(
      OrchestrationTokenUsageSchema.parse({
        provenance: 'estimated',
        provider: 'codex',
        method: 'session-baseline-delta',
        baselineTotalTokens: 100,
        currentTotalTokens: 140,
        totalTokens: 40,
        observedAt: '2026-08-25T00:00:00.000Z'
      }).provenance
    ).toBe('estimated')
    expect(
      OrchestrationTokenUsageSchema.parse({
        provenance: 'unavailable',
        reason: 'session-not-linked',
        observedAt: '2026-08-25T00:00:00.000Z'
      }).provenance
    ).toBe('unavailable')
  })

  it('rejects token estimates that do not match their provider-session delta', () => {
    expect(
      OrchestrationTokenUsageSchema.safeParse({
        provenance: 'estimated',
        provider: 'codex',
        method: 'session-baseline-delta',
        baselineTotalTokens: 100,
        currentTotalTokens: 140,
        totalTokens: 39,
        observedAt: '2026-08-25T00:00:00.000Z'
      }).success
    ).toBe(false)
  })

  it('uses only the SSH-safe host verdict vocabulary', () => {
    expect(
      OrchestrationWorkerHostObservationSchema.safeParse({
        verdict: 'disconnected',
        observedAt: '2026-08-25T00:00:00.000Z',
        reason: 'relay unavailable'
      }).success
    ).toBe(false)
    expect(
      OrchestrationWorkerHostObservationSchema.parse({
        verdict: 'unverifiable',
        observedAt: '2026-08-25T00:00:00.000Z',
        reason: 'relay unavailable'
      }).verdict
    ).toBe('unverifiable')
  })
})
