import {
  AgentResourceInventorySchema,
  type AgentResourceInventory
} from '../../shared/agent-resource-inventory'
import type { Repo } from '../../shared/repository/repo-types'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import { discoverSkills } from '../skills/discovery/skill-native-discovery'
import type { SkillProviderRootOverrides } from '../skills/providers/skill-provider-destinations'
import { readAgentResourceContentForInspection } from './agent-resource-content-hash'
import { buildMcpResourcePickerInventory } from './orchestration-mcp-resource-inventory'
import {
  adaptSkillDiscoveryToResourceInventory,
  type RegisteredAgentResourceProject
} from './skill-resource-descriptor-adapter'
import { findNativeOrchestrationResourcePickerProject } from './orchestration-resource-project-registration'

export async function buildNativeOrchestrationResourcePickerInventory(args: {
  scope: 'global' | 'project'
  projectId?: string
  executionHostId: ExecutionHostId
  repos: readonly Repo[]
  homeDir?: string
  providerRootOverrides?: SkillProviderRootOverrides
  refresh?: boolean
  signal?: AbortSignal
}): Promise<AgentResourceInventory> {
  const projectRepo =
    args.scope === 'project' && args.projectId
      ? findNativeOrchestrationResourcePickerProject({
          repos: args.repos,
          projectId: args.projectId,
          executionHostId: args.executionHostId
        })
      : undefined
  if (args.scope === 'project' && !projectRepo) {
    throw new Error(`Registered project not found: ${args.projectId ?? ''}`)
  }
  const projects: RegisteredAgentResourceProject[] = projectRepo
    ? [{ projectId: args.projectId!, rootPath: projectRepo.path }]
    : []
  const discovery = await discoverSkills({
    repos: projectRepo ? [projectRepo] : [],
    homeDir: args.homeDir,
    includeCwd: false,
    providerRootOverrides: args.providerRootOverrides,
    refresh: args.refresh
  })
  const skillInventory = adaptSkillDiscoveryToResourceInventory({
    discovery,
    executionHostId: args.executionHostId,
    projects
  })
  const mcpInventory = await buildMcpResourcePickerInventory({
    scope: args.scope,
    ...(projectRepo ? { project: projects[0] } : {}),
    executionHostId: args.executionHostId,
    sourceHost: { kind: 'execution-host', executionHostId: args.executionHostId },
    homeDir: args.homeDir,
    readContents: async (paths) => {
      const reads = new Map()
      await Promise.all(
        Array.from(new Set(paths), async (filePath) => {
          reads.set(filePath, await readAgentResourceContentForInspection(filePath, args.signal))
        })
      )
      return reads
    }
  })
  return AgentResourceInventorySchema.parse({
    entries: [...skillInventory.entries, ...mcpInventory.entries].filter(
      ({ descriptor }) =>
        descriptor.scope === args.scope &&
        (args.scope === 'global' || descriptor.projectId === args.projectId)
    ),
    sources: [...skillInventory.sources, ...mcpInventory.sources].filter(
      (source) =>
        source.scope === args.scope &&
        (args.scope === 'global' || source.projectId === args.projectId)
    ),
    checkedAt: new Date().toISOString()
  })
}
