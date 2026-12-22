import {
  AgentResourceDescriptorSchema,
  buildAgentResourceDescriptorId
} from '../../shared/agent-resource-index'
import type {
  AgentResourceInventoryEntry,
  AgentResourceSourceObservation
} from '../../shared/agent-resource-inventory'
import {
  AgentResourceInventoryEntrySchema,
  AgentResourceSourceObservationSchema
} from '../../shared/agent-resource-inventory'
import type { McpConfigInspection } from '../../shared/mcp/configuration/mcp-config'

export type McpResourceInspectionSource = {
  sourceHint: string
  executionHostId: string
  scope: 'global' | 'project'
  projectId: string | null
  relativePath: string
  contentHash: string | null
  modifiedAt: number | null
  checkedAt: string
  availabilityOverride?: 'unverifiable'
  inspection: McpConfigInspection
}

export function adaptMcpInspectionsToResourceInventory(
  sources: readonly McpResourceInspectionSource[]
): { entries: AgentResourceInventoryEntry[]; sources: AgentResourceSourceObservation[] } {
  const entries: AgentResourceInventoryEntry[] = []
  const observations: AgentResourceSourceObservation[] = []
  for (const source of sources) {
    const provider = source.inspection.candidate.format
    observations.push(
      AgentResourceSourceObservationSchema.parse({
        sourceHint: source.sourceHint,
        kind: 'mcp',
        scope: source.scope,
        projectId: source.projectId,
        executionHostId: source.executionHostId,
        providers: [provider],
        availability: source.availabilityOverride ?? configAvailability(source.inspection),
        checkedAt: source.checkedAt
      })
    )
    if (source.inspection.status !== 'valid') {
      continue
    }
    for (const server of source.inspection.servers) {
      const availability = server.status === 'enabled' ? 'available' : 'invalid'
      const id = buildAgentResourceDescriptorId({
        executionHostId: source.executionHostId,
        scope: source.scope,
        projectId: source.projectId,
        provider,
        sourceIdentity: `${source.sourceHint}\0${server.name}`
      })
      const descriptor = AgentResourceDescriptorSchema.parse({
        id,
        logicalKey: server.name,
        kind: 'mcp',
        scope: source.scope,
        projectId: source.projectId,
        executionHostId: source.executionHostId,
        provider,
        displayName: server.name,
        sourceHint: source.sourceHint,
        relativePath: source.relativePath,
        contentHash: source.contentHash,
        modifiedAt: source.modifiedAt,
        availability,
        evidence: 'mcp-config'
      })
      entries.push(
        AgentResourceInventoryEntrySchema.parse({
          descriptor,
          sanitizedSummary: {
            kind: 'mcp',
            serverName: server.name,
            transport: server.transport,
            status: server.status,
            envKeys: Object.keys(server.env ?? {}),
            toolNames: [],
            capabilities: []
          }
        })
      )
    }
  }
  return { entries, sources: observations }
}

function configAvailability(
  inspection: McpConfigInspection
): AgentResourceSourceObservation['availability'] {
  if (inspection.status === 'invalid') {
    return 'invalid'
  }
  return inspection.status === 'missing' ? 'missing' : 'available'
}
