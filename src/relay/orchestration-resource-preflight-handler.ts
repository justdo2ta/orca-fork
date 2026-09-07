import { buildNativeOrchestrationResourceInventory } from '../main/agent-resources/native-orchestration-resource-inventory'
import { resolveEnvironmentSkillProviderRoots } from '../main/skills/skill-provider-runtime-roots'
import {
  ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD,
  OrchestrationResourcePreflightRelayParamsSchema
} from '../shared/orchestration-resource-relay-contract'
import type { Repo } from '../shared/repo-types'
import type { RelayDispatcher } from './dispatcher'
import type { SkillProviderRootOverrides } from '../main/skills/skill-provider-destinations'

export class OrchestrationResourcePreflightHandler {
  constructor(
    dispatcher: RelayDispatcher,
    options: {
      homeDirectory?: string
      providerRootOverrides?: SkillProviderRootOverrides
    } = {}
  ) {
    dispatcher.onRequest(ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD, (params, context) => {
      const input = OrchestrationResourcePreflightRelayParamsSchema.parse(params)
      const repos = input.projects.map(
        (project): Repo => ({
          id: project.projectId,
          path: project.rootPath,
          displayName: project.projectId,
          badgeColor: '#000000',
          addedAt: 0,
          kind: 'folder',
          executionHostId: 'local'
        })
      )
      return buildNativeOrchestrationResourceInventory({
        policy: input.policy,
        scope: input.scope,
        executionHostId: input.executionHostId,
        repos,
        projects: input.projects,
        ...(input.runProjectId ? { runProjectId: input.runProjectId } : {}),
        homeDir: options.homeDirectory,
        providerRootOverrides:
          options.providerRootOverrides ?? resolveEnvironmentSkillProviderRoots(),
        refresh: true,
        signal: context.signal
      })
    })
  }
}
