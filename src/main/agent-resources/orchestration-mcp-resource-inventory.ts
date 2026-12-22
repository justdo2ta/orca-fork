import { homedir } from 'node:os'
import { basename, join, type posix } from 'node:path'
import type { AgentResourceInventory } from '../../shared/agent-resource-inventory'
import {
  inspectMcpConfigContent,
  type McpConfigInspection
} from '../../shared/mcp/configuration/mcp-config'
import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope
} from '../../shared/orchestration-playbook-types'
import {
  selectorTarget,
  type OrchestrationResourceResolutionContext
} from '../../shared/orchestration-resource-selector-resolution'
import type { AgentResourceContentRead } from './agent-resource-content-hash'
import {
  buildAgentResourceSourceRegistry,
  type AgentResourceSourceHost
} from './agent-resource-source-registry'
import {
  adaptMcpInspectionsToResourceInventory,
  type McpResourceInspectionSource
} from './mcp-resource-descriptor-adapter'
import type { RegisteredAgentResourceProject } from './skill-resource-descriptor-adapter'
import { stablePathId } from '../skills/discovery/skill-discovery-classification'

type ResourcePathApi = Pick<typeof posix, 'basename' | 'join'>

type PendingMcpInspection = Omit<McpResourceInspectionSource, 'inspection' | 'checkedAt'> & {
  rootPath: string
  candidate: McpResourceInspectionSource['inspection']['candidate']
}

export async function buildMcpResourceInventory(args: {
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
  executionHostId: string
  sourceHost: AgentResourceSourceHost
  projects: readonly RegisteredAgentResourceProject[]
  runProjectId?: string
  fixedExecutionHostIds?: ReadonlyMap<string, string>
  homeDir?: string
  pathApi?: ResourcePathApi
  readContents: (paths: readonly string[]) => Promise<ReadonlyMap<string, AgentResourceContentRead>>
}): Promise<Pick<AgentResourceInventory, 'entries' | 'sources'>> {
  const pathApi = args.pathApi ?? { basename, join }
  const context: OrchestrationResourceResolutionContext = {
    playbookScope: args.scope,
    ...(args.runProjectId ? { runProjectId: args.runProjectId } : {}),
    runExecutionHostId: args.executionHostId,
    fixedExecutionHostIds: args.fixedExecutionHostIds ?? new Map()
  }
  const globalSources = buildAgentResourceSourceRegistry({
    host: args.sourceHost,
    homeDir: args.homeDir ?? homedir(),
    pathApi: args.pathApi
  }).filter((source) => source.kind === 'mcp')
  const specs = new Map<string, PendingMcpInspection>()

  for (const stage of args.policy.workflow.stages) {
    for (const binding of stage.resourceBindings) {
      if (binding.kind !== 'mcp') {
        continue
      }
      const target = selectorTarget(binding.selector, context)
      if (!target || target.executionHostId !== args.executionHostId) {
        continue
      }
      for (const source of globalSources) {
        if (!source.providers.some((provider) => provider === binding.selector.provider)) {
          continue
        }
        const project =
          target.scope === 'project'
            ? args.projects.find(({ projectId }) => projectId === target.projectId)
            : undefined
        if (target.scope === 'project' && !project) {
          continue
        }
        const sourceHint = project
          ? projectMcpSourceHint(project.projectId, source.candidate)
          : source.sourceHint
        specs.set(sourceHint, {
          sourceHint,
          executionHostId: args.executionHostId,
          scope: target.scope,
          projectId: target.projectId,
          relativePath: source.candidate.relativePath,
          contentHash: null,
          modifiedAt: null,
          rootPath: project
            ? pathApi.join(project.rootPath, source.candidate.relativePath)
            : source.rootPath,
          candidate: source.candidate
        })
      }
    }
  }

  const reads = await args.readContents(Array.from(specs.values(), (spec) => spec.rootPath))
  const inspections = Array.from(specs.values(), ({ rootPath, candidate, ...spec }) => {
    const read = reads.get(rootPath)
    if (!read) {
      throw new Error('MCP resource inspection returned an incomplete response.')
    }
    return mcpInspectionSource(spec, candidate, read)
  })
  return adaptMcpInspectionsToResourceInventory(inspections)
}

export async function buildMcpResourcePickerInventory(args: {
  scope: 'global' | 'project'
  project?: RegisteredAgentResourceProject
  executionHostId: string
  sourceHost: AgentResourceSourceHost
  homeDir?: string
  pathApi?: ResourcePathApi
  readContents: (paths: readonly string[]) => Promise<ReadonlyMap<string, AgentResourceContentRead>>
}): Promise<Pick<AgentResourceInventory, 'entries' | 'sources'>> {
  const pathApi = args.pathApi ?? { basename, join }
  const sources = buildAgentResourceSourceRegistry({
    host: args.sourceHost,
    homeDir: args.homeDir ?? homedir(),
    pathApi: args.pathApi
  }).filter((source) => source.kind === 'mcp')
  const specs = sources.map((source): PendingMcpInspection => {
    const project = args.scope === 'project' ? args.project : undefined
    const sourceHint = project
      ? projectMcpSourceHint(project.projectId, source.candidate)
      : source.sourceHint
    return {
      sourceHint,
      executionHostId: args.executionHostId,
      scope: args.scope,
      projectId: project?.projectId ?? null,
      relativePath: source.candidate.relativePath,
      contentHash: null,
      modifiedAt: null,
      rootPath: project
        ? pathApi.join(project.rootPath, source.candidate.relativePath)
        : source.rootPath,
      candidate: source.candidate
    }
  })
  const reads = await args.readContents(specs.map((spec) => spec.rootPath))
  return adaptMcpInspectionsToResourceInventory(
    specs.map(({ rootPath, candidate, ...spec }) => {
      const read = reads.get(rootPath)
      if (!read) {
        throw new Error('MCP resource picker inspection returned an incomplete response.')
      }
      return mcpInspectionSource(spec, candidate, read)
    })
  )
}

function mcpInspectionSource(
  spec: Omit<McpResourceInspectionSource, 'inspection' | 'checkedAt'>,
  candidate: McpResourceInspectionSource['inspection']['candidate'],
  read: AgentResourceContentRead
): McpResourceInspectionSource {
  const checkedAt = new Date().toISOString()
  if (read.availability === 'available') {
    return {
      ...spec,
      contentHash: read.contentHash,
      modifiedAt: read.modifiedAt,
      checkedAt,
      inspection: inspectMcpConfigContent(candidate, read.content.toString('utf8'))
    }
  }
  const inspection: McpConfigInspection =
    read.availability === 'missing'
      ? inspectMcpConfigContent(candidate, null)
      : {
          candidate,
          exists: read.availability === 'invalid',
          status: 'invalid',
          servers: [],
          error: 'The MCP config could not be safely inspected.'
        }
  return {
    ...spec,
    contentHash: null,
    modifiedAt: read.modifiedAt,
    checkedAt,
    ...(read.availability === 'unverifiable'
      ? { availabilityOverride: 'unverifiable' as const }
      : {}),
    inspection
  }
}

function projectMcpSourceHint(
  projectId: string,
  candidate: McpResourceInspectionSource['inspection']['candidate']
): string {
  return `project-${encodeURIComponent(projectId)}-mcp-${candidate.format}-${stablePathId(candidate.relativePath.replaceAll('\\', '/'))}`
}
