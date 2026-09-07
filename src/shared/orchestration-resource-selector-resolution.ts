import {
  AgentResourceSelectorResolutionSchema,
  type AgentResourceDescriptor,
  type AgentResourceSelectorResolution
} from './agent-resource-index'
import type { AgentResourceInventory } from './agent-resource-inventory'
import type {
  AgentResourceSelector,
  OrchestrationPlaybookScope,
  StageResourceBinding
} from './orchestration-playbook-types'

export type OrchestrationResourceResolutionContext = {
  playbookScope: OrchestrationPlaybookScope
  runProjectId?: string
  runExecutionHostId: string
  fixedExecutionHostIds: ReadonlyMap<string, string>
}

export function resolveOrchestrationResourceBinding(params: {
  stageId: string
  binding: StageResourceBinding
  inventory: AgentResourceInventory
  context: OrchestrationResourceResolutionContext
}): AgentResourceSelectorResolution {
  const target = selectorTarget(params.binding.selector, params.context)
  if (!target) {
    return resolution(params.stageId, params.binding.id, 'invalid', [])
  }
  const matches = params.inventory.entries
    .map((entry) => entry.descriptor)
    .filter(
      (descriptor) =>
        descriptor.kind === params.binding.kind &&
        descriptor.scope === target.scope &&
        descriptor.projectId === target.projectId &&
        descriptor.executionHostId === target.executionHostId &&
        descriptor.provider === params.binding.selector.provider &&
        descriptor.logicalKey === params.binding.selector.logicalKey &&
        (!params.binding.selector.sourceHint ||
          descriptor.sourceHint === params.binding.selector.sourceHint)
    )
    .sort((left, right) => left.id.localeCompare(right.id))
  if (matches.length > 1) {
    return resolution(params.stageId, params.binding.id, 'ambiguous', matches)
  }
  if (matches.length === 1) {
    return resolution(
      params.stageId,
      params.binding.id,
      descriptorResolutionStatus(matches[0]!),
      matches
    )
  }

  const sources = params.inventory.sources.filter(
    (source) =>
      source.kind === params.binding.kind &&
      source.scope === target.scope &&
      source.projectId === target.projectId &&
      source.executionHostId === target.executionHostId &&
      source.providers.includes(params.binding.selector.provider) &&
      (!params.binding.selector.sourceHint ||
        source.sourceHint === params.binding.selector.sourceHint)
  )
  const status =
    sources.length === 0 || sources.some((source) => source.availability === 'unverifiable')
      ? 'unverifiable'
      : sources.some((source) => source.availability === 'invalid')
        ? 'invalid'
        : 'missing'
  return resolution(params.stageId, params.binding.id, status, [])
}

export function selectorTarget(
  selector: AgentResourceSelector,
  context: OrchestrationResourceResolutionContext
): { scope: 'global' | 'project'; projectId: string | null; executionHostId: string } | null {
  const executionHostId =
    selector.executionHost.kind === 'run-host'
      ? context.runExecutionHostId.trim()
      : context.fixedExecutionHostIds.get(selector.executionHost.environmentId)?.trim()
  if (!executionHostId) {
    return null
  }
  if (selector.scope === 'global') {
    return { scope: 'global', projectId: null, executionHostId }
  }
  const projectId =
    selector.scope === 'fixed-project' ? selector.projectId : context.runProjectId?.trim()
  if (
    !projectId ||
    (selector.scope === 'fixed-project' && context.playbookScope.kind === 'global')
  ) {
    return null
  }
  return { scope: 'project', projectId, executionHostId }
}

function descriptorResolutionStatus(
  descriptor: AgentResourceDescriptor
): Exclude<AgentResourceSelectorResolution['status'], 'ambiguous'> {
  return descriptor.availability === 'available' ? 'resolved' : descriptor.availability
}

function resolution(
  stageId: string,
  bindingId: string,
  status: AgentResourceSelectorResolution['status'],
  matches: AgentResourceDescriptor[]
): AgentResourceSelectorResolution {
  return AgentResourceSelectorResolutionSchema.parse({ stageId, bindingId, status, matches })
}
