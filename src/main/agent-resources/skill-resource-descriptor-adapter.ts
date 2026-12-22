import { isAbsolute, relative } from 'node:path'
import type { posix } from 'node:path'
import {
  AgentResourceDescriptorSchema,
  buildAgentResourceDescriptorId,
  isSafeAgentResourceRelativePath
} from '../../shared/agent-resource-index'
import type {
  AgentResourceInventoryEntry,
  AgentResourceSourceObservation
} from '../../shared/agent-resource-inventory'
import {
  AgentResourceInventoryEntrySchema,
  AgentResourceSourceObservationSchema
} from '../../shared/agent-resource-inventory'
import type {
  DiscoveredSkill,
  SkillDiscoveryResult,
  SkillDiscoverySource,
  SkillProvider
} from '../../shared/skills/discovery/skills'
import type { AgentResourceContentObservation } from './agent-resource-content-hash'

type ResourcePathApi = Pick<typeof posix, 'isAbsolute' | 'relative'>

export type RegisteredAgentResourceProject = {
  projectId: string
  rootPath: string
}

export function adaptSkillDiscoveryToResourceInventory(args: {
  discovery: SkillDiscoveryResult
  executionHostId: string
  projects: readonly RegisteredAgentResourceProject[]
  contentObservations?: ReadonlyMap<string, AgentResourceContentObservation>
  pathApi?: ResourcePathApi
}): { entries: AgentResourceInventoryEntry[]; sources: AgentResourceSourceObservation[] } {
  const pathApi = args.pathApi ?? { isAbsolute, relative }
  const checkedAt = new Date(args.discovery.scannedAt).toISOString()
  const sourceScopes = args.discovery.sources.flatMap((source) => {
    const scope = scopeForSource(source, args.projects, pathApi)
    return scope ? [{ source, ...scope }] : []
  })
  const sources = sourceScopes.map(({ source, scope, projectId }) =>
    AgentResourceSourceObservationSchema.parse({
      sourceHint: source.id,
      kind: 'skill',
      scope,
      projectId,
      executionHostId: args.executionHostId,
      providers: source.providers,
      availability: sourceAvailability(source),
      checkedAt
    })
  )
  const entries = new Map<string, AgentResourceInventoryEntry>()

  for (const skill of args.discovery.skills) {
    const scope = scopeForSkill(skill, args.projects, pathApi)
    if (!scope) {
      continue
    }
    const relativePath = portableRelativePath(pathApi.relative(scope.rootPath, skill.skillFilePath))
    if (!relativePath || !isSafeAgentResourceRelativePath(relativePath)) {
      continue
    }
    for (const provider of skill.providers) {
      const source = sourceForSkill(skill, provider, scope, sourceScopes, pathApi)
      const discoveredAvailability =
        source?.source.skippedReason === 'unavailable' ||
        source?.source.skippedReason === 'remote-repo'
          ? 'unverifiable'
          : 'available'
      const contentObservation = args.contentObservations?.get(skill.skillFilePath)
      const availability = contentObservation?.availability ?? discoveredAvailability
      const sourceHint = source?.source.id ?? `${skill.sourceKind}-${provider}`
      const id = buildAgentResourceDescriptorId({
        executionHostId: args.executionHostId,
        scope: scope.scope,
        projectId: scope.projectId,
        provider,
        sourceIdentity: skill.id
      })
      const descriptor = AgentResourceDescriptorSchema.parse({
        id,
        logicalKey: skill.name,
        kind: 'skill',
        scope: scope.scope,
        projectId: scope.projectId,
        executionHostId: args.executionHostId,
        provider,
        displayName: skill.name,
        sourceHint,
        relativePath,
        contentHash: contentObservation?.contentHash ?? null,
        modifiedAt: contentObservation ? contentObservation.modifiedAt : skill.updatedAt,
        availability,
        evidence: contentObservation
          ? 'filesystem'
          : availability === 'unverifiable'
            ? 'last-known'
            : 'skill-discovery'
      })
      entries.set(
        id,
        AgentResourceInventoryEntrySchema.parse({
          descriptor,
          sanitizedSummary: { kind: 'skill', name: skill.name, provider, sourceHint }
        })
      )
    }
  }
  return { entries: Array.from(entries.values()), sources }
}

function scopeForSource(
  source: SkillDiscoverySource,
  projects: readonly RegisteredAgentResourceProject[],
  pathApi: ResourcePathApi
): { scope: 'global' | 'project'; projectId: string | null } | null {
  if (source.sourceKind !== 'repo') {
    return { scope: 'global', projectId: null }
  }
  const project = containingProject(source.path, projects, pathApi)
  return project ? { scope: 'project', projectId: project.projectId } : null
}

function scopeForSkill(
  skill: DiscoveredSkill,
  projects: readonly RegisteredAgentResourceProject[],
  pathApi: ResourcePathApi
): { scope: 'global' | 'project'; projectId: string | null; rootPath: string } | null {
  if (skill.sourceKind !== 'repo') {
    const rootPath = longestContainingPath(
      skill.skillFilePath,
      skill.rootPaths ?? [skill.rootPath],
      pathApi
    )
    return rootPath ? { scope: 'global', projectId: null, rootPath } : null
  }
  const project = containingProject(skill.skillFilePath, projects, pathApi)
  return project
    ? { scope: 'project', projectId: project.projectId, rootPath: project.rootPath }
    : null
}

function sourceForSkill(
  skill: DiscoveredSkill,
  provider: SkillProvider,
  scope: { scope: 'global' | 'project'; projectId: string | null },
  sources: readonly {
    source: SkillDiscoverySource
    scope: 'global' | 'project'
    projectId: string | null
  }[],
  pathApi: ResourcePathApi
) {
  const roots = skill.rootPaths ?? [skill.rootPath]
  const matches = sources.filter(
    ({ source, scope: sourceScope, projectId }) =>
      sourceScope === scope.scope &&
      projectId === scope.projectId &&
      roots.some((root) => pathApi.relative(root, source.path) === '') &&
      source.providers.includes(provider)
  )
  return (
    matches.find(
      ({ source }) =>
        source.skippedReason !== 'unavailable' && source.skippedReason !== 'remote-repo'
    ) ?? matches[0]
  )
}

function containingProject(
  pathValue: string,
  projects: readonly RegisteredAgentResourceProject[],
  pathApi: ResourcePathApi
): RegisteredAgentResourceProject | undefined {
  return [...projects]
    .filter((project) => isWithin(project.rootPath, pathValue, pathApi))
    .sort((left, right) => right.rootPath.length - left.rootPath.length)[0]
}

function longestContainingPath(
  pathValue: string,
  roots: readonly string[],
  pathApi: ResourcePathApi
): string | undefined {
  return [...roots]
    .filter((root) => isWithin(root, pathValue, pathApi))
    .sort((left, right) => right.length - left.length)[0]
}

function isWithin(rootPath: string, pathValue: string, pathApi: ResourcePathApi): boolean {
  const relativePath = pathApi.relative(rootPath, pathValue)
  return (
    relativePath !== '' &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..\\`) &&
    !relativePath.startsWith('../') &&
    !pathApi.isAbsolute(relativePath)
  )
}

function portableRelativePath(pathValue: string): string {
  return pathValue.replaceAll('\\', '/')
}

function sourceAvailability(
  source: SkillDiscoverySource
): AgentResourceSourceObservation['availability'] {
  if (source.skippedReason === 'unavailable' || source.skippedReason === 'remote-repo') {
    return 'unverifiable'
  }
  return source.exists ? 'available' : 'missing'
}
