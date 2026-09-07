import { describe, expect, it } from 'vitest'
import { OrchestrationResourceSanitizedSummarySchema } from './orchestration-run-resource-snapshot'

describe('Run resource snapshot contract', () => {
  it('retains only allowlisted MCP metadata and never config values', () => {
    const parsed = OrchestrationResourceSanitizedSummarySchema.parse({
      kind: 'mcp',
      serverName: 'filesystem',
      transport: 'stdio',
      status: 'enabled',
      envKeys: ['API_KEY'],
      toolNames: ['read_file'],
      capabilities: ['tools'],
      command: 'node server.js --token=live-secret',
      url: 'https://user:password@example.test',
      env: { API_KEY: 'live-secret' }
    })

    expect(parsed).toEqual({
      kind: 'mcp',
      serverName: 'filesystem',
      transport: 'stdio',
      status: 'enabled',
      envKeys: ['API_KEY'],
      toolNames: ['read_file'],
      capabilities: ['tools']
    })
  })

  it('rejects known token patterns even in allowlisted summary fields', () => {
    expect(
      OrchestrationResourceSanitizedSummarySchema.safeParse({
        kind: 'skill',
        name: 'sk-abcdefghijklmnopqrstuvwxyz',
        provider: 'codex'
      }).success
    ).toBe(false)
  })
})
