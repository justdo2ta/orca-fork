import { z } from 'zod'
import {
  AgentResourceSelectorResolutionSchema,
  buildAgentResourceDescriptorId,
  type AgentResourceSelectorResolution
} from './agent-resource-index'
import {
  AgentResourceInventorySchema,
  type AgentResourceInventory,
  type AgentResourceInventoryEntry
} from './agent-resource-inventory'
import {
  diagnoseOrchestrationPlaybookV2,
  OrchestrationDiagnosticSchema
} from './orchestration-playbook-diagnostics'
import {
  OrchestrationPlaybookPolicyV2Schema,
  type OrchestrationPlaybookPolicyV2,
  type OrchestrationPlaybookScope,
  type StageResourceBinding
} from './orchestration-playbook-types'
import {
  resolveOrchestrationResourceBinding,
  selectorTarget,
  type OrchestrationResourceResolutionContext
} from './orchestration-resource-selector-resolution'
import {
  OrchestrationRunResourceSnapshotInputSchema,
  type OrchestrationResourceSanitizedSummary,
  type OrchestrationRunResourceSnapshotInput
} from './orchestration-run-resource-snapshot'

export const OrchestrationResourcePreflightResultSchema = z.object({
  status: z.enum(['ready', 'decision-required', 'blocked']),
  resolutions: z.array(AgentResourceSelectorResolutionSchema).max(1_200),
  diagnostics: z.array(OrchestrationDiagnosticSchema).max(5_000),
  snapshots: z.array(OrchestrationRunResourceSnapshotInputSchema).max(1_200),
  checkedAt: z.string().datetime({ offset: true })
})
export type OrchestrationResourcePreflightResult = z.infer<
  typeof OrchestrationResourcePreflightResultSchema
>

export function buildOrchestrationResourcePreflight(params: {
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
  runProjectId?: string
  runExecutionHostId: string
  fixedExecutionHostIds?: ReadonlyMap<string, string>
  inventory: AgentResourceInventory
}): OrchestrationResourcePreflightResult {
  const policy = OrchestrationPlaybookPolicyV2Schema.parse(params.policy)
  const inventory = AgentResourceInventorySchema.parse(params.inventory)
  const context: OrchestrationResourceResolutionContext = {
    playbookScope: params.scope,
    ...(params.runProjectId ? { runProjectId: params.runProjectId } : {}),
    runExecutionHostId: params.runExecutionHostId,
    fixedExecutionHostIds: params.fixedExecutionHostIds ?? new Map()
  }
  const resolutions = policy.workflow.stages.flatMap((stage) =>
    stage.resourceBindings.map((binding) =>
      resolveOrchestrationResourceBinding({
        stageId: stage.id,
        binding,
        inventory,
        context
      })
    )
  )
  const diagnostics = diagnoseOrchestrationPlaybookV2({
    policy,
    scope: params.scope,
    phase: 'activation',
    ...(params.runProjectId ? { runProjectId: params.runProjectId } : {}),
    registeredEnvironmentIds: Array.from(context.fixedExecutionHostIds.keys()),
    resourceResolutions: resolutions
  })
  const entriesById = new Map(inventory.entries.map((entry) => [entry.descriptor.id, entry]))
  const resolutionsByBinding = new Map(
    resolutions.map((resolution) => [`${resolution.stageId}\0${resolution.bindingId}`, resolution])
  )
  const snapshots = policy.workflow.stages.flatMap((stage) =>
    stage.resourceBindings.flatMap((binding) => {
      const resolution = resolutionsByBinding.get(`${stage.id}\0${binding.id}`)!
      const snapshot = snapshotForResolution(
        stage.id,
        binding,
        resolution,
        entriesById,
        inventory.checkedAt,
        context
      )
      return snapshot ? [snapshot] : []
    })
  )
  const hasBlocker = diagnostics.some((diagnostic) => diagnostic.severity === 'blocker')
  const requiresDecision = diagnostics.some((diagnostic) =>
    diagnostic.remediation.some((remediation) => remediation.kind === 'open-decision-gate')
  )
  return OrchestrationResourcePreflightResultSchema.parse({
    status: hasBlocker
      ? 'blocked'
      : requiresDecision
        ? 'decision-required'
        : snapshots.length === resolutions.length
          ? 'ready'
          : 'blocked',
    resolutions,
    diagnostics,
    snapshots,
    checkedAt: inventory.checkedAt
  })
}

function snapshotForResolution(
  stageId: string,
  binding: StageResourceBinding,
  resolution: AgentResourceSelectorResolution,
  entriesById: ReadonlyMap<string, AgentResourceInventoryEntry>,
  checkedAt: string,
  context: OrchestrationResourceResolutionContext
): OrchestrationRunResourceSnapshotInput | null {
  if (resolution.status === 'ambiguous') {
    return null
  }
  const target = selectorTarget(binding.selector, context)
  if (!target) {
    return null
  }
  const descriptor = resolution.matches[0]
  const entry = descriptor ? entriesById.get(descriptor.id) : undefined
  const resourceId =
    descriptor?.id ??
    buildAgentResourceDescriptorId({
      executionHostId: target.executionHostId,
      scope: target.scope,
      projectId: target.projectId,
      provider: binding.selector.provider,
      sourceIdentity: `selector:${binding.kind}:${binding.selector.logicalKey}:${binding.selector.sourceHint ?? '*'}`
    })
  return OrchestrationRunResourceSnapshotInputSchema.parse({
    stageId,
    bindingId: binding.id,
    resourceId,
    executionHostId: target.executionHostId,
    contentHash: descriptor?.contentHash ?? null,
    sanitizedSummary: entry?.sanitizedSummary ?? fallbackSummary(binding, resolution.status),
    availability: resolutionAvailability(resolution.status),
    checkedAt
  })
}

function fallbackSummary(
  binding: StageResourceBinding,
  status: AgentResourceSelectorResolution['status']
): OrchestrationResourceSanitizedSummary {
  if (binding.kind === 'skill') {
    return {
      kind: 'skill',
      name: binding.selector.logicalKey,
      provider: binding.selector.provider,
      ...(binding.selector.sourceHint ? { sourceHint: binding.selector.sourceHint } : {})
    }
  }
  return {
    kind: 'mcp',
    serverName: binding.selector.logicalKey,
    transport: 'unknown',
    status: status === 'unverifiable' ? 'unverifiable' : 'invalid',
    envKeys: [],
    toolNames: [],
    capabilities: []
  }
}

function resolutionAvailability(
  status: Exclude<AgentResourceSelectorResolution['status'], 'ambiguous'>
): OrchestrationRunResourceSnapshotInput['availability'] {
  return status === 'resolved' ? 'available' : status
}
