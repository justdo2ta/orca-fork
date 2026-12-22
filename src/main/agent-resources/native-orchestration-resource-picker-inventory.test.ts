import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Repo } from '../../shared/repository/repo-types'
import { buildNativeOrchestrationResourcePickerInventory } from './native-orchestration-resource-picker-inventory'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function repo(id: string, path: string): Repo {
  return {
    id,
    path,
    displayName: id,
    badgeColor: '#000000',
    addedAt: 1,
    kind: 'folder',
    executionHostId: 'local'
  }
}

describe('native orchestration resource picker inventory', () => {
  it('lists only the requested registered scope and sanitizes MCP values', async () => {
    const root = mkdtempSync(join(tmpdir(), 'orca-resource-picker-'))
    temporaryDirectories.push(root)
    const homeDir = join(root, 'home')
    const projectPath = join(root, 'project')
    mkdirSync(join(homeDir, '.codex', 'skills', 'review'), { recursive: true })
    mkdirSync(join(projectPath, '.agents', 'skills', 'deploy'), { recursive: true })
    writeFileSync(
      join(homeDir, '.codex', 'skills', 'review', 'SKILL.md'),
      '---\nname: review\n---\nReview.'
    )
    writeFileSync(
      join(projectPath, '.agents', 'skills', 'deploy', 'SKILL.md'),
      '---\nname: deploy\n---\nDeploy.'
    )
    writeFileSync(
      join(homeDir, '.mcp.json'),
      JSON.stringify({
        mcpServers: { globalServer: { command: 'node', env: { TOKEN: 'secret' } } }
      })
    )
    writeFileSync(
      join(projectPath, '.mcp.json'),
      JSON.stringify({ mcpServers: { projectServer: { url: 'https://secret.test/mcp' } } })
    )

    const globalInventory = await buildNativeOrchestrationResourcePickerInventory({
      scope: 'global',
      executionHostId: 'local',
      repos: [repo('project-1', projectPath)],
      homeDir,
      providerRootOverrides: {}
    })
    const projectInventory = await buildNativeOrchestrationResourcePickerInventory({
      scope: 'project',
      projectId: 'repo:project-1',
      executionHostId: 'local',
      repos: [repo('project-1', projectPath)],
      homeDir,
      providerRootOverrides: {}
    })

    expect(globalInventory.entries.map((entry) => entry.descriptor.logicalKey)).toEqual(
      expect.arrayContaining(['review', 'globalServer'])
    )
    expect(globalInventory.entries.map((entry) => entry.descriptor.logicalKey)).not.toContain(
      'deploy'
    )
    expect(projectInventory.entries.map((entry) => entry.descriptor.logicalKey)).toEqual(
      expect.arrayContaining(['deploy', 'projectServer'])
    )
    expect(JSON.stringify([globalInventory, projectInventory])).not.toContain('secret.test')
    expect(JSON.stringify([globalInventory, projectInventory])).not.toContain('"secret"')
  })
})
