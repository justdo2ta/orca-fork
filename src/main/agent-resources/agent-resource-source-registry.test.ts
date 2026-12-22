import { posix, win32 } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MCP_CONFIG_CANDIDATES } from '../../shared/mcp/configuration/mcp-config'
import { buildAgentResourceSourceRegistry } from './agent-resource-source-registry'

describe('agent resource source registry', () => {
  it('registers only allowlisted global Skill and MCP sources for the owning host', () => {
    const sources = buildAgentResourceSourceRegistry({
      host: { kind: 'execution-host', executionHostId: 'runtime:worker-a' },
      homeDir: '/home/orca',
      pathApi: posix,
      providerRootOverrides: {}
    })

    expect(sources).not.toHaveLength(0)
    expect(sources.every((source) => source.executionHostId === 'runtime:worker-a')).toBe(true)
    expect(sources.every((source) => source.scope === 'global')).toBe(true)
    expect(
      sources.some((source) => source.kind === 'skill' && source.sourceHint === 'home-codex')
    ).toBe(true)
    expect(sources.filter((source) => source.kind === 'mcp')).toHaveLength(
      MCP_CONFIG_CANDIDATES.length
    )
    expect(sources.some((source) => source.rootPath.includes('/workspace/'))).toBe(false)
  })

  it('keeps logical hints portable while host-owned source IDs remain isolated', () => {
    const local = buildAgentResourceSourceRegistry({
      host: { kind: 'execution-host', executionHostId: 'local' },
      homeDir: '/Users/example',
      pathApi: posix,
      providerRootOverrides: {}
    })
    const remote = buildAgentResourceSourceRegistry({
      host: { kind: 'execution-host', executionHostId: 'ssh:build-box' },
      homeDir: '/home/example',
      pathApi: posix,
      providerRootOverrides: {}
    })
    const localCodex = local.find((source) => source.sourceHint === 'home-codex')
    const remoteCodex = remote.find((source) => source.sourceHint === 'home-codex')

    expect(localCodex?.sourceHint).toBe(remoteCodex?.sourceHint)
    expect(localCodex?.id).not.toBe(remoteCodex?.id)
    expect(localCodex?.rootPath).toBe('/Users/example/.codex/skills')
    expect(remoteCodex?.rootPath).toBe('/home/example/.codex/skills')
  })

  it('isolates WSL global sources from Windows-native local sources', () => {
    const native = buildAgentResourceSourceRegistry({
      host: { kind: 'execution-host', executionHostId: 'local' },
      homeDir: 'C:\\Users\\example',
      pathApi: win32,
      providerRootOverrides: {}
    })
    const wsl = buildAgentResourceSourceRegistry({
      host: { kind: 'wsl', distro: 'Ubuntu 24.04' },
      homeDir: '/home/example',
      pathApi: posix,
      providerRootOverrides: {}
    })
    const nativeCodex = native.find((source) => source.sourceHint === 'home-codex')
    const wslCodex = wsl.find((source) => source.sourceHint === 'home-codex')

    expect(nativeCodex?.executionHostId).toBe('local')
    expect(wslCodex?.executionHostId).toBe('wsl:Ubuntu%2024.04')
    expect(nativeCodex?.id).not.toBe(wslCodex?.id)
  })

  it('rejects unknown execution host identifiers', () => {
    expect(() =>
      buildAgentResourceSourceRegistry({
        host: { kind: 'execution-host', executionHostId: 'remote-without-kind' }
      })
    ).toThrow('Invalid execution host ID')
  })
})
