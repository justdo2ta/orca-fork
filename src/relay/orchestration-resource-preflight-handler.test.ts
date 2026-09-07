import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../shared/orchestration-playbook-samples'
import { AgentResourceInventorySchema } from '../shared/agent-resource-inventory'
import type {
  OrchestrationPlaybookPolicyV2,
  StageResourceBinding
} from '../shared/orchestration-playbook-types'
import { buildOrchestrationResourcePreflight } from '../shared/orchestration-resource-preflight'
import { ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD } from '../shared/orchestration-resource-relay-contract'
import type { MethodHandler, RelayDispatcher } from './dispatcher'
import { OrchestrationResourcePreflightHandler } from './orchestration-resource-preflight-handler'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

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

function binding(
  id: string,
  kind: 'skill' | 'mcp',
  provider: string,
  logicalKey: string
): StageResourceBinding {
  return {
    id,
    kind,
    selector: {
      scope: 'global',
      executionHost: { kind: 'run-host' },
      provider,
      logicalKey
    },
    required: true,
    approval: 'inherit',
    inputs: []
  }
}

describe('relay orchestration resource preflight handler', () => {
  it('discovers and sanitizes resources on the SSH host', async () => {
    const root = await mkdtemp(join(tmpdir(), 'orca-relay-resource-preflight-'))
    roots.push(root)
    const home = join(root, 'home')
    await mkdir(join(home, '.codex', 'skills', 'review'), { recursive: true })
    await writeFile(
      join(home, '.codex', 'skills', 'review', 'SKILL.md'),
      '---\nname: review\n---\nReview safely.'
    )
    await writeFile(
      join(home, '.mcp.json'),
      JSON.stringify({
        mcpServers: { build: { command: 'node', env: { API_KEY: 'secret-value' } } }
      })
    )
    const handlers = new Map<string, MethodHandler>()
    const dispatcher = {
      onRequest: vi.fn((method: string, handler: MethodHandler) => handlers.set(method, handler))
    } as unknown as RelayDispatcher
    new OrchestrationResourcePreflightHandler(dispatcher, {
      homeDirectory: home,
      providerRootOverrides: {}
    })
    const selectedPolicy = policy([
      binding('review', 'skill', 'codex', 'review'),
      binding('build', 'mcp', 'workspace', 'build')
    ])

    const inventory = await handlers.get(ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD)!(
      {
        policy: selectedPolicy,
        scope: { kind: 'global' },
        executionHostId: 'ssh:build-box',
        projects: []
      },
      { clientId: 1, isStale: () => false, signal: new AbortController().signal }
    )
    const preflight = buildOrchestrationResourcePreflight({
      policy: selectedPolicy,
      scope: { kind: 'global' },
      runExecutionHostId: 'ssh:build-box',
      inventory: AgentResourceInventorySchema.parse(inventory)
    })

    expect(preflight.status).toBe('ready')
    expect(preflight.snapshots).toHaveLength(2)
    expect(JSON.stringify(inventory)).not.toContain('secret-value')
    expect(JSON.stringify(inventory)).not.toContain('command')
  })
})
