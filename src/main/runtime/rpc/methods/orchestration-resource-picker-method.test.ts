import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../core'

vi.mock('../../../agent-resources/native-orchestration-resource-picker-inventory', () => ({
  buildNativeOrchestrationResourcePickerInventory: vi.fn()
}))

import { buildNativeOrchestrationResourcePickerInventory } from '../../../agent-resources/native-orchestration-resource-picker-inventory'
import { ORCHESTRATION_RESOURCE_PICKER_METHOD } from './orchestration-resource-picker-method'

const skillEntry = {
  descriptor: {
    id: 'resource-1',
    logicalKey: 'deploy-skill',
    kind: 'skill' as const,
    scope: 'global' as const,
    projectId: null,
    executionHostId: 'local',
    provider: 'codex',
    displayName: 'Deploy Skill',
    sourceHint: 'codex-home-skills',
    relativePath: 'deploy/SKILL.md',
    contentHash: null,
    modifiedAt: 1,
    availability: 'available' as const,
    evidence: 'skill-discovery' as const
  },
  sanitizedSummary: {
    kind: 'skill' as const,
    name: 'Deploy Skill',
    provider: 'codex',
    sourceHint: 'codex-home-skills'
  }
}

function context(repos: unknown[]): RpcContext {
  return {
    runtime: {
      listRepos: () => repos,
      resolveProjectRuntimeForWorktree: () => ({
        status: 'resolved',
        runtime: { kind: 'native' }
      })
    }
  } as unknown as RpcContext
}

async function call(params: Record<string, unknown>, ctx: RpcContext) {
  const parsed = ORCHESTRATION_RESOURCE_PICKER_METHOD.params?.parse(params)
  return ORCHESTRATION_RESOURCE_PICKER_METHOD.handler(parsed, ctx)
}

describe('orchestration resource picker RPC', () => {
  beforeEach(() => {
    vi.mocked(buildNativeOrchestrationResourcePickerInventory).mockClear()
    vi.mocked(buildNativeOrchestrationResourcePickerInventory).mockResolvedValue({
      entries: [skillEntry],
      sources: [],
      checkedAt: '2026-08-25T00:00:00.000Z'
    })
  })

  it('returns only matching sanitized host-owned entries', async () => {
    const result = await call({ scope: 'global', kind: 'skill', query: 'deploy' }, context([]))

    expect(result).toEqual({
      status: 'ready',
      entries: [skillEntry],
      checkedAt: '2026-08-25T00:00:00.000Z'
    })
  })

  it('resolves a project identity to its host-local repo before scanning', async () => {
    const project = {
      id: 'project-1',
      path: '/local/project',
      displayName: 'Project',
      badgeColor: '#000000',
      addedAt: 1,
      kind: 'folder',
      executionHostId: 'local'
    }

    const result = await call({ scope: 'project', projectId: 'repo:project-1' }, context([project]))

    expect(result).toMatchObject({ status: 'ready' })
    expect(buildNativeOrchestrationResourcePickerInventory).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: 'repo:project-1', repos: [project] })
    )
  })

  it('keeps a remote project unverifiable without scanning its path locally', async () => {
    const result = await call(
      { scope: 'project', projectId: 'repo:project-1' },
      context([
        {
          id: 'project-1',
          path: '/remote/project',
          displayName: 'Project',
          badgeColor: '#000000',
          addedAt: 1,
          kind: 'folder',
          connectionId: 'ssh-1',
          executionHostId: 'ssh:ssh-1'
        }
      ])
    )

    expect(result).toMatchObject({ status: 'unverifiable', entries: [] })
    expect(buildNativeOrchestrationResourcePickerInventory).not.toHaveBeenCalled()
  })
})
