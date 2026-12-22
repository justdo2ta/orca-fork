import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import type { posix } from 'node:path'
import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import { normalizeExecutionHostId } from '../../shared/execution-host/execution-host'
import {
  MCP_CONFIG_CANDIDATES,
  type McpConfigCandidate,
  type McpConfigFormat
} from '../../shared/mcp/configuration/mcp-config'
import type { SkillProvider, SkillSourceKind } from '../../shared/skills/discovery/skills'
import { buildSkillDiscoverySources } from '../skills/discovery/skill-discovery-sources'
import { stablePathId } from '../skills/discovery/skill-discovery-classification'
import type { SkillProviderRootOverrides } from '../skills/providers/skill-provider-destinations'

type AgentResourcePathApi = Pick<typeof posix, 'basename' | 'join'>
export type AgentResourceSourceHostId = ExecutionHostId | `wsl:${string}`

export type AgentResourceSourceHost =
  | { kind: 'execution-host'; executionHostId: string }
  | { kind: 'wsl'; distro: string }

type AgentResourceSourceBase = {
  id: string
  executionHostId: AgentResourceSourceHostId
  scope: 'global'
  sourceHint: string
  label: string
  rootPath: string
}

export type AgentResourceSkillSource = AgentResourceSourceBase & {
  kind: 'skill'
  providers: SkillProvider[]
  sourceKind: Exclude<SkillSourceKind, 'repo'>
}

export type AgentResourceMcpSource = AgentResourceSourceBase & {
  kind: 'mcp'
  providers: McpConfigFormat[]
  candidate: McpConfigCandidate
}

export type AgentResourceSource = AgentResourceSkillSource | AgentResourceMcpSource

export function buildAgentResourceSourceRegistry(args: {
  host: AgentResourceSourceHost
  homeDir?: string
  pathApi?: AgentResourcePathApi
  providerRootOverrides?: SkillProviderRootOverrides
  mcpCandidates?: readonly McpConfigCandidate[]
}): AgentResourceSource[] {
  const executionHostId = resolveSourceHostId(args.host)
  const pathApi = args.pathApi ?? { basename, join }
  const homeDir = args.homeDir ?? homedir()
  const skillSources = buildSkillDiscoverySources({
    homeDir,
    includeCwd: false,
    pathApi: args.pathApi,
    providerRootOverrides: args.providerRootOverrides
  })
    .filter(
      (source): source is typeof source & { sourceKind: Exclude<SkillSourceKind, 'repo'> } =>
        source.sourceKind !== 'repo'
    )
    .map((source): AgentResourceSkillSource => ({
      id: registrySourceId(executionHostId, 'skill', source.id),
      executionHostId,
      scope: 'global',
      sourceHint: source.id,
      label: source.label,
      rootPath: source.path,
      kind: 'skill',
      providers: source.providers,
      sourceKind: source.sourceKind
    }))
  const mcpSources = (args.mcpCandidates ?? MCP_CONFIG_CANDIDATES).map(
    (candidate): AgentResourceMcpSource => {
      const sourceHint = mcpSourceHint(candidate)
      return {
        id: registrySourceId(executionHostId, 'mcp', sourceHint),
        executionHostId,
        scope: 'global',
        sourceHint,
        label: candidate.label,
        rootPath: pathApi.join(homeDir, candidate.relativePath),
        kind: 'mcp',
        providers: [candidate.format],
        candidate
      }
    }
  )
  return [...skillSources, ...mcpSources]
}

function mcpSourceHint(candidate: McpConfigCandidate): string {
  return `mcp-${candidate.format}-${stablePathId(candidate.relativePath.replaceAll('\\', '/'))}`
}

function registrySourceId(
  executionHostId: AgentResourceSourceHostId,
  kind: AgentResourceSource['kind'],
  sourceHint: string
): string {
  return `${encodeURIComponent(executionHostId)}:${kind}:${sourceHint}`
}

function resolveSourceHostId(host: AgentResourceSourceHost): AgentResourceSourceHostId {
  if (host.kind === 'wsl') {
    return toWslAgentResourceExecutionHostId(host.distro)
  }
  const executionHostId = normalizeExecutionHostId(host.executionHostId)
  if (!executionHostId) {
    throw new Error(`Invalid execution host ID: ${host.executionHostId}`)
  }
  return executionHostId
}

export function toWslAgentResourceExecutionHostId(distroValue: string): `wsl:${string}` {
  const distro = distroValue.trim()
  if (!distro || distro.length > 256) {
    throw new Error(`Invalid WSL distro: ${distroValue}`)
  }
  return `wsl:${encodeURIComponent(distro)}`
}
