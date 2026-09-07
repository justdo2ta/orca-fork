import type {
  AgentResourceInventoryEntry,
  AgentResourceSourceObservation
} from '../../shared/agent-resource-inventory'
import type { OrchestrationPlaybookPolicyV2 } from '../../shared/orchestration-playbook-types'
import {
  selectorTarget,
  type OrchestrationResourceResolutionContext
} from '../../shared/orchestration-resource-selector-resolution'

type ResourceBindings =
  OrchestrationPlaybookPolicyV2['workflow']['stages'][number]['resourceBindings']

export function filterOrchestrationResourceInventory(args: {
  entries: readonly AgentResourceInventoryEntry[]
  sources: readonly AgentResourceSourceObservation[]
  bindings: ResourceBindings
  context: OrchestrationResourceResolutionContext
}): {
  entries: AgentResourceInventoryEntry[]
  sources: AgentResourceSourceObservation[]
} {
  return {
    entries: args.entries.filter((entry) =>
      args.bindings.some((binding) => {
        const target = selectorTarget(binding.selector, args.context)
        const descriptor = entry.descriptor
        return (
          target !== null &&
          descriptor.kind === binding.kind &&
          descriptor.scope === target.scope &&
          descriptor.projectId === target.projectId &&
          descriptor.executionHostId === target.executionHostId &&
          descriptor.provider === binding.selector.provider &&
          descriptor.logicalKey === binding.selector.logicalKey &&
          (!binding.selector.sourceHint || descriptor.sourceHint === binding.selector.sourceHint)
        )
      })
    ),
    sources: args.sources.filter((source) =>
      args.bindings.some((binding) => {
        const target = selectorTarget(binding.selector, args.context)
        return (
          target !== null &&
          source.kind === binding.kind &&
          source.scope === target.scope &&
          source.projectId === target.projectId &&
          source.executionHostId === target.executionHostId &&
          source.providers.includes(binding.selector.provider) &&
          (!binding.selector.sourceHint || source.sourceHint === binding.selector.sourceHint)
        )
      })
    )
  }
}
