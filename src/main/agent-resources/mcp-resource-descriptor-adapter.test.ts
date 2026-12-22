import { describe, expect, it } from 'vitest'
import {
  inspectMcpConfigContent,
  MCP_CONFIG_CANDIDATES,
  type McpConfigInspection
} from '../../shared/mcp/configuration/mcp-config'
import {
  adaptMcpInspectionsToResourceInventory,
  type McpResourceInspectionSource
} from './mcp-resource-descriptor-adapter'

const candidate = MCP_CONFIG_CANDIDATES[0]!

function source(inspection: McpConfigInspection): McpResourceInspectionSource {
  return {
    sourceHint: 'project-workspace-mcp',
    executionHostId: 'local',
    scope: 'project',
    projectId: 'project-1',
    relativePath: '.mcp.json',
    contentHash: 'a'.repeat(64),
    modifiedAt: 100,
    checkedAt: '2026-08-25T10:00:00.000Z',
    inspection
  }
}

describe('MCP resource descriptor adapter', () => {
  it('keeps server metadata while dropping command, URL, and environment values', () => {
    const inspection = inspectMcpConfigContent(
      candidate,
      JSON.stringify({
        mcpServers: {
          filesystem: {
            command: 'node --token=secret-value',
            env: { API_KEY: 'secret-value', MODE: 'read-only' }
          }
        }
      })
    )

    const result = adaptMcpInspectionsToResourceInventory([source(inspection)])

    expect(result.entries).toEqual([
      expect.objectContaining({
        descriptor: expect.objectContaining({
          logicalKey: 'filesystem',
          kind: 'mcp',
          provider: 'workspace',
          scope: 'project',
          availability: 'available'
        }),
        sanitizedSummary: {
          kind: 'mcp',
          serverName: 'filesystem',
          transport: 'stdio',
          status: 'enabled',
          envKeys: ['API_KEY', 'MODE'],
          toolNames: [],
          capabilities: []
        }
      })
    ])
    expect(JSON.stringify(result)).not.toContain('secret-value')
    expect(JSON.stringify(result)).not.toContain('node --token')
  })

  it('preserves missing and invalid config evidence without inventing servers', () => {
    const missing = source(inspectMcpConfigContent(candidate, null))
    const invalid = { ...source(inspectMcpConfigContent(candidate, '{')), sourceHint: 'invalid' }

    const result = adaptMcpInspectionsToResourceInventory([missing, invalid])

    expect(result.entries).toEqual([])
    expect(result.sources).toEqual([
      expect.objectContaining({ sourceHint: 'project-workspace-mcp', availability: 'missing' }),
      expect.objectContaining({ sourceHint: 'invalid', availability: 'invalid' })
    ])
  })

  it('marks disabled servers invalid for execution', () => {
    const inspection = inspectMcpConfigContent(
      candidate,
      JSON.stringify({ mcpServers: { disabled: { command: 'node', disabled: true } } })
    )

    const result = adaptMcpInspectionsToResourceInventory([source(inspection)])

    expect(result.entries[0]).toMatchObject({
      descriptor: { availability: 'invalid' },
      sanitizedSummary: { status: 'disabled' }
    })
  })
})
