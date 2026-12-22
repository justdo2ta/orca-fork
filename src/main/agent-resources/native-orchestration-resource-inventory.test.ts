import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../shared/orchestration-playbook-samples'
import type {
  OrchestrationPlaybookPolicyV2,
  StageResourceBinding
} from '../../shared/orchestration-playbook-types'
import { buildOrchestrationResourcePreflight } from '../../shared/orchestration-resource-preflight'
import type { Repo } from '../../shared/repository/repo-types'
import { buildNativeOrchestrationResourceInventory } from './native-orchestration-resource-inventory'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function makePolicy(bindings: StageResourceBinding[]): OrchestrationPlaybookPolicyV2 {
  const source = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  return {
    ...source,
    schemaVersion: 2,
    workflow: {
      ...source.workflow,
      stages: source.workflow.stages.map((stage, index) => ({
        ...stage,
        requiredAccess: 'read-only' as const,
        pathClaims: { read: [], write: [] },
        resourceBindings: index === 0 ? bindings : []
      }))
    }
  }
}

function resourceBinding(
  id: string,
  kind: 'skill' | 'mcp',
  scope: 'global' | 'run-project',
  provider: string,
  logicalKey: string
): StageResourceBinding {
  return {
    id,
    kind,
    selector: {
      scope,
      executionHost: { kind: 'run-host' },
      provider,
      logicalKey
    },
    required: true,
    approval: 'inherit',
    inputs: []
  }
}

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

describe('native orchestration resource inventory', () => {
  it('discovers, hashes, and sanitizes selected global and folder-project resources', async () => {
    const root = mkdtempSync(join(tmpdir(), 'orca-native-resource-inventory-'))
    temporaryDirectories.push(root)
    const homeDir = join(root, 'home')
    const projectPath = join(root, 'folder-project')
    const globalSkillPath = join(homeDir, '.codex', 'skills', 'review', 'SKILL.md')
    const projectSkillPath = join(projectPath, '.agents', 'skills', 'deploy', 'SKILL.md')
    mkdirSync(join(homeDir, '.codex', 'skills', 'review'), { recursive: true })
    mkdirSync(join(projectPath, '.agents', 'skills', 'deploy'), { recursive: true })
    writeFileSync(globalSkillPath, '---\nname: review\n---\nReview safely.')
    writeFileSync(projectSkillPath, '---\nname: deploy\n---\nDeploy safely.')
    writeFileSync(
      join(homeDir, '.mcp.json'),
      JSON.stringify({
        mcpServers: { globalServer: { command: 'node', env: { API_KEY: 'secret-value' } } }
      })
    )
    writeFileSync(
      join(projectPath, '.claude.json'),
      JSON.stringify({ mcpServers: { projectServer: { url: 'https://example.test/mcp' } } })
    )
    const policy = makePolicy([
      resourceBinding('global-skill', 'skill', 'global', 'codex', 'review'),
      resourceBinding('project-skill', 'skill', 'run-project', 'agent-skills', 'deploy'),
      resourceBinding('global-mcp', 'mcp', 'global', 'workspace', 'globalServer'),
      resourceBinding('project-mcp', 'mcp', 'run-project', 'claude', 'projectServer')
    ])

    const inventory = await buildNativeOrchestrationResourceInventory({
      policy,
      scope: { kind: 'project', projectId: 'repo:project-1' },
      executionHostId: 'local',
      repos: [repo('project-1', projectPath)],
      runProjectId: 'repo:project-1',
      homeDir,
      providerRootOverrides: {}
    })
    const preflight = buildOrchestrationResourcePreflight({
      policy,
      scope: { kind: 'project', projectId: 'repo:project-1' },
      runProjectId: 'repo:project-1',
      runExecutionHostId: 'local',
      inventory
    })

    expect(preflight.status).toBe('ready')
    expect(preflight.snapshots).toHaveLength(4)
    expect(preflight.snapshots.every((snapshot) => snapshot.contentHash !== null)).toBe(true)
    expect(JSON.stringify(inventory)).not.toContain('secret-value')
    expect(JSON.stringify(inventory)).not.toContain('https://example.test/mcp')
    expect(inventory.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          descriptor: expect.objectContaining({
            logicalKey: 'deploy',
            scope: 'project',
            projectId: 'repo:project-1',
            relativePath: '.agents/skills/deploy/SKILL.md'
          })
        }),
        expect.objectContaining({
          sanitizedSummary: expect.objectContaining({
            kind: 'mcp',
            serverName: 'globalServer',
            envKeys: ['API_KEY']
          })
        })
      ])
    )
  })
})
