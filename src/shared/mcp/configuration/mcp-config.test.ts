import { describe, expect, it } from 'vitest'
import { inspectMcpConfigContent, type McpConfigCandidate } from './mcp-config'
import { maskMcpSecretText, maskMcpUrl } from './mcp-server-inspection'

const workspaceMcpConfig: McpConfigCandidate = {
  format: 'workspace',
  label: 'Workspace',
  relativePath: '.mcp.json',
  serversPath: ['mcpServers']
}

describe('inspectMcpConfigContent', () => {
  it('accepts strict JSON with a leading UTF-8 BOM and lists its servers', () => {
    const inspection = inspectMcpConfigContent(
      workspaceMcpConfig,
      '\uFEFF{ "mcpServers": { "github": { "command": "npx" } } }'
    )

    expect(inspection.status).toBe('valid')
    expect(inspection.servers).toEqual([expect.objectContaining({ name: 'github' })])
  })

  it.each([
    [{ type: 'stdio' }, 'stdio', 'invalid'],
    [{ type: 'stdio', url: 'https://example.com/mcp' }, 'stdio', 'invalid'],
    [{ type: 'local', url: 'https://example.com/mcp' }, 'stdio', 'invalid'],
    [{ transport: 'sse', command: 'npx' }, 'stdio', 'enabled'],
    [{ command: '   ' }, 'unknown', 'invalid'],
    [{ type: 'http', url: ' \t ' }, 'http', 'invalid'],
    [{ serverUrl: 'https://example.com/mcp' }, 'unknown', 'invalid'],
    [{ type: 'sse', url: 'https://example.com/sse' }, 'http', 'enabled'],
    [{ command: 'npx' }, 'stdio', 'enabled']
  ])('summarizes %j as %s/%s', (entry, transport, status) => {
    const inspection = inspectMcpConfigContent(
      workspaceMcpConfig,
      JSON.stringify({ mcpServers: { server: entry } })
    )

    expect(inspection.servers[0]).toMatchObject({ transport, status })
  })

  it('keeps only the field used by the declared transport', () => {
    const inspection = inspectMcpConfigContent(
      workspaceMcpConfig,
      JSON.stringify({
        mcpServers: { server: { type: 'stdio', command: 'npx', url: 'https://example.com/mcp' } }
      })
    )

    expect(inspection.servers[0]).toMatchObject({
      transport: 'stdio',
      status: 'enabled',
      command: 'npx'
    })
    expect(inspection.servers[0]?.url).toBeUndefined()
  })

  it('attaches inspection error codes for invalid JSON and server issues', () => {
    const invalidJson = inspectMcpConfigContent(workspaceMcpConfig, '{bad json')
    expect(invalidJson.errorCode).toBe('invalid-json')
    expect(invalidJson.errorDetail).toBeTruthy()
    expect(invalidJson.error).toBe(invalidJson.errorDetail)

    const invalidServers = inspectMcpConfigContent(
      workspaceMcpConfig,
      JSON.stringify({
        mcpServers: {
          notObj: 'invalid',
          noTransport: {},
          noUrl: { type: 'http' },
          noCmd: { type: 'stdio' }
        }
      })
    )
    expect(invalidServers.servers.map((server) => server.issueCode)).toEqual([
      'entry-not-object',
      'missing-command-or-url',
      'missing-url',
      'missing-command'
    ])
  })

  it('masks credentials embedded in a server URL without losing the server identity', () => {
    const result = inspectMcpConfigContent(
      workspaceMcpConfig,
      JSON.stringify({
        mcpServers: {
          userinfo: { type: 'http', url: 'https://deploy:hunter2@mcp.example.com/sse' },
          query: { type: 'http', url: 'https://mcp.example.com/sse?api_key=abc123&region=eu' },
          fragment: { type: 'http', url: 'https://mcp.example.com/sse#access_token=abc123' },
          plain: { type: 'http', url: 'https://mcp.example.com/sse' }
        }
      })
    )

    expect(result.servers.map((server) => server.url)).toEqual([
      'https://••••••••@mcp.example.com/sse',
      'https://mcp.example.com/sse?api_key=••••••••&region=eu',
      'https://mcp.example.com/sse#access_token=••••••••',
      'https://mcp.example.com/sse'
    ])
  })

  it('masks secrets inlined in a stdio command string', () => {
    const result = inspectMcpConfigContent(
      workspaceMcpConfig,
      JSON.stringify({
        mcpServers: {
          inline: { command: 'npx server --api-key=sk-live-abcdefghijkl --port 3000' },
          bare: { command: 'npx' }
        }
      })
    )

    expect(result.servers.map((server) => server.command)).toEqual([
      'npx server --api-key=•••••••• --port 3000',
      'npx'
    ])
  })

  it('masks bare token shapes anywhere in a url or command', () => {
    expect(maskMcpUrl('https://mcp.example.com/sk-live-abcdefghijkl/sse')).toBe(
      'https://mcp.example.com/••••••••/sse'
    )
    expect(maskMcpSecretText('run --header "Authorization: Bearer ghp_abcdefghijklmnop"')).toBe(
      'run --header "Authorization: Bearer ••••••••"'
    )
  })

  it('leaves a url it cannot parse as a credentialed url untouched apart from token shapes', () => {
    expect(maskMcpUrl('not a url at all')).toBe('not a url at all')
  })
})
