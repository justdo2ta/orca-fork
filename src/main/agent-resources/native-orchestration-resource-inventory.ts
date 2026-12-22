import {
  AgentResourceInventorySchema,
  type AgentResourceInventory
} from '../../shared/agent-resource-inventory'
import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope
} from '../../shared/orchestration-playbook-types'
import type { Repo } from '../../shared/repository/repo-types'
import { discoverSkills } from '../skills/discovery/skill-native-discovery'
import type { SkillProviderRootOverrides } from '../skills/providers/skill-provider-destinations'
import {
  readAgentResourceContentForInspection,
  type AgentResourceContentObservation,
  type AgentResourceContentRead
} from './agent-resource-content-hash'
import { buildMcpResourceInventory } from './orchestration-mcp-resource-inventory'
import {
  adaptSkillDiscoveryToResourceInventory,
  type RegisteredAgentResourceProject
} from './skill-resource-descriptor-adapter'
import type { OrchestrationResourceResolutionContext } from '../../shared/orchestration-resource-selector-resolution'
import { filterOrchestrationResourceInventory } from './orchestration-resource-inventory-filter'
import { buildOrchestrationProjectIdByRepoId } from './orchestration-resource-project-registration'

const RESOURCE_HASH_CONCURRENCY = 8

export async function buildNativeOrchestrationResourceInventory(args: {
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
  executionHostId: string
  repos: readonly Repo[]
  projects?: readonly RegisteredAgentResourceProject[]
  runProjectId?: string
  fixedExecutionHostIds?: ReadonlyMap<string, string>
  homeDir?: string
  providerRootOverrides?: SkillProviderRootOverrides
  refresh?: boolean
  signal?: AbortSignal
}): Promise<AgentResourceInventory> {
  const projectIdByRepoId = buildOrchestrationProjectIdByRepoId(args.repos)
  const projects =
    args.projects ??
    args.repos.flatMap((repo): RegisteredAgentResourceProject[] => {
      const projectId = projectIdByRepoId.get(repo.id)
      return projectId ? [{ projectId, rootPath: repo.path }] : []
    })
  const context: OrchestrationResourceResolutionContext = {
    playbookScope: args.scope,
    ...(args.runProjectId ? { runProjectId: args.runProjectId } : {}),
    runExecutionHostId: args.executionHostId,
    fixedExecutionHostIds: args.fixedExecutionHostIds ?? new Map()
  }
  const bindings = args.policy.workflow.stages.flatMap((stage) => stage.resourceBindings)
  const skillDiscovery = await discoverSkills({
    repos: [...args.repos],
    homeDir: args.homeDir,
    includeCwd: false,
    providerRootOverrides: args.providerRootOverrides,
    refresh: args.refresh
  })
  const skillFiles = skillDiscovery.skills
    .filter((skill) =>
      bindings.some(
        (binding) =>
          binding.kind === 'skill' &&
          binding.selector.logicalKey === skill.name &&
          skill.providers.some((provider) => provider === binding.selector.provider)
      )
    )
    .map((skill) => skill.skillFilePath)
  const contentObservations = await observeResourceFiles(skillFiles, args.signal)
  const skillInventory = adaptSkillDiscoveryToResourceInventory({
    discovery: skillDiscovery,
    executionHostId: args.executionHostId,
    projects,
    contentObservations
  })
  const mcpInventory = await buildMcpResourceInventory({
    policy: args.policy,
    scope: args.scope,
    executionHostId: args.executionHostId,
    sourceHost: { kind: 'execution-host', executionHostId: args.executionHostId },
    projects,
    ...(args.runProjectId ? { runProjectId: args.runProjectId } : {}),
    fixedExecutionHostIds: args.fixedExecutionHostIds,
    homeDir: args.homeDir,
    readContents: (paths) => readResourceFiles(paths, args.signal)
  })
  const { entries, sources } = filterOrchestrationResourceInventory({
    entries: [...skillInventory.entries, ...mcpInventory.entries],
    sources: [...skillInventory.sources, ...mcpInventory.sources],
    bindings,
    context
  })
  return AgentResourceInventorySchema.parse({
    entries,
    sources,
    checkedAt: new Date().toISOString()
  })
}

async function observeResourceFiles(
  paths: readonly string[],
  signal?: AbortSignal
): Promise<Map<string, AgentResourceContentObservation>> {
  const uniquePaths = Array.from(new Set(paths))
  const observations = new Map<string, AgentResourceContentObservation>()
  let cursor = 0
  const workers = Array.from(
    { length: Math.min(RESOURCE_HASH_CONCURRENCY, uniquePaths.length) },
    async () => {
      while (cursor < uniquePaths.length) {
        const pathIndex = cursor
        cursor += 1
        const filePath = uniquePaths[pathIndex]!
        const { content: _content, ...observation } = await readAgentResourceContentForInspection(
          filePath,
          signal
        )
        observations.set(filePath, observation)
      }
    }
  )
  await Promise.all(workers)
  return observations
}

async function readResourceFiles(
  paths: readonly string[],
  signal?: AbortSignal
): Promise<Map<string, AgentResourceContentRead>> {
  const reads = new Map<string, AgentResourceContentRead>()
  await Promise.all(
    Array.from(new Set(paths), async (filePath) => {
      reads.set(filePath, await readAgentResourceContentForInspection(filePath, signal))
    })
  )
  return reads
}
