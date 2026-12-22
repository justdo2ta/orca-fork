import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../shared/orchestration-playbook-samples'
import type {
  OrchestrationPlaybookPolicyV2,
  StageResourceBinding
} from '../../shared/orchestration-playbook-types'
import { buildOrchestrationResourcePreflight } from '../../shared/orchestration-resource-preflight'
import type { SkillDiscoveryResult } from '../../shared/skills/discovery/skills'
import type { AgentResourceContentRead } from './agent-resource-content-hash'
import { buildWslOrchestrationResourceInventory } from './wsl-orchestration-resource-inventory'

const { discoverSkillsInWslMock, readWslAgentResourceContentsMock } = vi.hoisted(() => ({
  discoverSkillsInWslMock: vi.fn(),
  readWslAgentResourceContentsMock: vi.fn()
}))

vi.mock('../skills/discovery/skill-discovery-wsl', () => ({
  discoverSkillsInWsl: discoverSkillsInWslMock
}))
vi.mock('./wsl-agent-resource-content', () => ({
  readWslAgentResourceContents: readWslAgentResourceContentsMock
}))

function binding(
  id: string,
  kind: 'skill' | 'mcp',
  scope: 'global' | 'run-project',
  provider: string,
  logicalKey: string
): StageResourceBinding {
  return {
    id,
    kind,
    selector: { scope, executionHost: { kind: 'run-host' }, provider, logicalKey },
    required: true,
    approval: 'inherit',
    inputs: []
  }
}

function policy(bindings: StageResourceBinding[]): OrchestrationPlaybookPolicyV2 {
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

function available(content: string): AgentResourceContentRead {
  const buffer = Buffer.from(content)
  return {
    availability: 'available',
    contentHash: createHash('sha256').update(buffer).digest('hex'),
    modifiedAt: 1000,
    content: buffer
  }
}

describe('WSL orchestration resource inventory', () => {
  it('keeps WSL global and folder-project resources host-owned and sanitized', async () => {
    const discovery: SkillDiscoveryResult = {
      skills: [
        {
          id: 'global-review',
          name: 'review',
          description: 'Review safely.',
          providers: ['codex'],
          sourceKind: 'home',
          sourceLabel: 'Codex home',
          rootPath: '/home/me/.codex/skills',
          rootPaths: ['/home/me/.codex/skills'],
          directoryPath: '/home/me/.codex/skills/review',
          skillFilePath: '/home/me/.codex/skills/review/SKILL.md',
          installed: true,
          updatedAt: 1000
        },
        {
          id: 'project-deploy',
          name: 'deploy',
          description: 'Deploy safely.',
          providers: ['agent-skills'],
          sourceKind: 'repo',
          sourceLabel: 'Repo app .agents',
          rootPath: '/workspace/app/.agents/skills',
          rootPaths: ['/workspace/app/.agents/skills'],
          directoryPath: '/workspace/app/.agents/skills/deploy',
          skillFilePath: '/workspace/app/.agents/skills/deploy/SKILL.md',
          installed: true,
          updatedAt: 1000
        }
      ],
      sources: [
        {
          id: 'home-codex',
          label: 'Codex home',
          path: '/home/me/.codex/skills',
          sourceKind: 'home',
          providers: ['codex'],
          owner: 'codex',
          exists: true
        },
        {
          id: 'repo-agents-project',
          label: 'Repo app .agents',
          path: '/workspace/app/.agents/skills',
          sourceKind: 'repo',
          providers: ['agent-skills'],
          owner: null,
          exists: true
        }
      ],
      scannedAt: Date.parse('2026-08-25T10:00:00.000Z')
    }
    discoverSkillsInWslMock.mockResolvedValue(discovery)
    const contents = new Map([
      ['/home/me/.codex/skills/review/SKILL.md', '# review'],
      ['/workspace/app/.agents/skills/deploy/SKILL.md', '# deploy'],
      [
        '/home/me/.mcp.json',
        JSON.stringify({
          mcpServers: { globalServer: { command: 'node', env: { API_KEY: 'secret-value' } } }
        })
      ],
      [
        '/workspace/app/.claude.json',
        JSON.stringify({ mcpServers: { projectServer: { url: 'https://secret.test/mcp' } } })
      ]
    ])
    readWslAgentResourceContentsMock.mockImplementation(
      async ({ paths }: { paths: string[] }) =>
        new Map(
          paths.map((path) => [
            path,
            contents.has(path)
              ? available(contents.get(path)!)
              : { availability: 'missing', contentHash: null, modifiedAt: null, content: null }
          ])
        )
    )
    const selectedPolicy = policy([
      binding('global-skill', 'skill', 'global', 'codex', 'review'),
      binding('project-skill', 'skill', 'run-project', 'agent-skills', 'deploy'),
      binding('global-mcp', 'mcp', 'global', 'workspace', 'globalServer'),
      binding('project-mcp', 'mcp', 'run-project', 'claude', 'projectServer')
    ])

    const inventory = await buildWslOrchestrationResourceInventory({
      policy: selectedPolicy,
      scope: { kind: 'project', projectId: 'project-1' },
      distro: 'Ubuntu 24.04',
      homeDir: '/home/me',
      projects: [{ projectId: 'project-1', rootPath: '/workspace/app' }],
      runProjectId: 'project-1',
      providerRootOverrides: {}
    })
    const preflight = buildOrchestrationResourcePreflight({
      policy: selectedPolicy,
      scope: { kind: 'project', projectId: 'project-1' },
      runProjectId: 'project-1',
      runExecutionHostId: 'wsl:Ubuntu%2024.04',
      inventory
    })

    expect(preflight.diagnostics).toEqual([])
    expect(preflight.status).toBe('ready')
    expect(preflight.snapshots).toHaveLength(4)
    expect(
      inventory.entries.every(
        ({ descriptor }) => descriptor.executionHostId === 'wsl:Ubuntu%2024.04'
      )
    ).toBe(true)
    expect(JSON.stringify(inventory)).not.toContain('secret-value')
    expect(JSON.stringify(inventory)).not.toContain('https://secret.test/mcp')
    expect(discoverSkillsInWslMock).toHaveBeenCalledWith(
      expect.objectContaining({ projectPaths: ['/workspace/app'] })
    )
  })
})
