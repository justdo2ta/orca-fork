import { posix as pathPosix } from 'node:path'
import {
  AgentResourceInventorySchema,
  type AgentResourceInventory
} from '../../shared/agent-resource-inventory'
import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope
} from '../../shared/orchestration-playbook-types'
import type { OrchestrationResourceResolutionContext } from '../../shared/orchestration-resource-selector-resolution'
import { discoverSkillsInWsl } from '../skills/discovery/skill-discovery-wsl'
import type { SkillProviderRootOverrides } from '../skills/providers/skill-provider-destinations'
import type { AgentResourceContentObservation } from './agent-resource-content-hash'
import { toWslAgentResourceExecutionHostId } from './agent-resource-source-registry'
import { buildMcpResourceInventory } from './orchestration-mcp-resource-inventory'
import { filterOrchestrationResourceInventory } from './orchestration-resource-inventory-filter'
import {
  adaptSkillDiscoveryToResourceInventory,
  type RegisteredAgentResourceProject
} from './skill-resource-descriptor-adapter'
import { readWslAgentResourceContents } from './wsl-agent-resource-content'

export async function buildWslOrchestrationResourceInventory(args: {
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
  distro: string
  homeDir: string
  projects: readonly RegisteredAgentResourceProject[]
  runProjectId?: string
  fixedExecutionHostIds?: ReadonlyMap<string, string>
  providerRootOverrides?: SkillProviderRootOverrides
  signal?: AbortSignal
}): Promise<AgentResourceInventory> {
  const executionHostId = toWslAgentResourceExecutionHostId(args.distro)
  const context: OrchestrationResourceResolutionContext = {
    playbookScope: args.scope,
    ...(args.runProjectId ? { runProjectId: args.runProjectId } : {}),
    runExecutionHostId: executionHostId,
    fixedExecutionHostIds: args.fixedExecutionHostIds ?? new Map()
  }
  const bindings = args.policy.workflow.stages.flatMap((stage) => stage.resourceBindings)
  const discovery = await discoverSkillsInWsl({
    distro: args.distro,
    homeDir: args.homeDir,
    cwd: args.projects[0]?.rootPath ?? args.homeDir,
    projectPaths: args.projects.map((project) => project.rootPath),
    providerRootOverrides: args.providerRootOverrides
  })
  const selectedSkillPaths = discovery.skills
    .filter((skill) =>
      bindings.some(
        (binding) =>
          binding.kind === 'skill' &&
          binding.selector.logicalKey === skill.name &&
          skill.providers.some((provider) => provider === binding.selector.provider)
      )
    )
    .map((skill) => skill.skillFilePath)
  const skillReads = await readWslAgentResourceContents({
    distro: args.distro,
    paths: selectedSkillPaths,
    signal: args.signal
  })
  const contentObservations = new Map<string, AgentResourceContentObservation>()
  for (const [path, { content: _content, ...observation }] of skillReads) {
    contentObservations.set(path, observation)
  }
  const skillInventory = adaptSkillDiscoveryToResourceInventory({
    discovery,
    executionHostId,
    projects: args.projects,
    contentObservations,
    pathApi: pathPosix
  })
  const mcpInventory = await buildMcpResourceInventory({
    policy: args.policy,
    scope: args.scope,
    executionHostId,
    sourceHost: { kind: 'wsl', distro: args.distro },
    projects: args.projects,
    ...(args.runProjectId ? { runProjectId: args.runProjectId } : {}),
    fixedExecutionHostIds: args.fixedExecutionHostIds,
    homeDir: args.homeDir,
    pathApi: pathPosix,
    readContents: (paths) =>
      readWslAgentResourceContents({ distro: args.distro, paths, signal: args.signal })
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
