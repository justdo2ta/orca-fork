import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import type { AgentResourceInventoryEntry } from '../../../../shared/agent-resource-inventory'
import {
  OrchestrationResourcePickerParamsSchema,
  OrchestrationResourcePickerResultSchema
} from '../../../../shared/orchestration-resource-picker-contract'
import { buildNativeOrchestrationResourcePickerInventory } from '../../../agent-resources/native-orchestration-resource-picker-inventory'
import { findNativeOrchestrationResourcePickerProject } from '../../../agent-resources/orchestration-resource-project-registration'
import { defineMethod } from '../core'

function matchesQuery(entry: AgentResourceInventoryEntry, query: string): boolean {
  const descriptor = entry.descriptor
  return [descriptor.displayName, descriptor.logicalKey, descriptor.provider, descriptor.sourceHint]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLocaleLowerCase().includes(query))
}

export const ORCHESTRATION_RESOURCE_PICKER_METHOD = defineMethod({
  name: 'agentOrchestration.resourcePickerList',
  permission: 'workspace',
  share: 'not-shared',
  params: OrchestrationResourcePickerParamsSchema,
  handler: async (params, { runtime }) => {
    const repos = runtime.listRepos()
    if (params.scope === 'project') {
      const projectId = params.projectId
      if (!projectId) {
        throw new Error('Project resource searches require a project ID.')
      }
      const project = findNativeOrchestrationResourcePickerProject({
        repos,
        projectId,
        executionHostId: LOCAL_EXECUTION_HOST_ID
      })
      const localProject = project && getRepoExecutionHostId(project) === LOCAL_EXECUTION_HOST_ID
      const projectRuntime = localProject
        ? runtime.resolveProjectRuntimeForWorktree(project.id)
        : undefined
      if (
        !localProject ||
        (projectRuntime &&
          (projectRuntime.status !== 'resolved' || projectRuntime.runtime.kind === 'wsl'))
      ) {
        return OrchestrationResourcePickerResultSchema.parse({
          status: 'unverifiable',
          entries: [],
          message:
            'This project inventory belongs to another execution host. It will be checked on that host when the Run starts.',
          checkedAt: new Date().toISOString()
        })
      }
    }
    const inventory = await buildNativeOrchestrationResourcePickerInventory({
      scope: params.scope,
      ...(params.projectId ? { projectId: params.projectId } : {}),
      executionHostId: LOCAL_EXECUTION_HOST_ID,
      repos,
      refresh: params.refresh
    })
    const query = params.query?.toLocaleLowerCase() ?? ''
    const entries = inventory.entries
      .filter(
        (entry) =>
          (!params.kind || entry.descriptor.kind === params.kind) &&
          (!query || matchesQuery(entry, query))
      )
      .sort((left, right) =>
        left.descriptor.displayName.localeCompare(right.descriptor.displayName)
      )
      .slice(0, params.limit)
    return OrchestrationResourcePickerResultSchema.parse({
      status: 'ready',
      entries,
      checkedAt: inventory.checkedAt
    })
  }
})
