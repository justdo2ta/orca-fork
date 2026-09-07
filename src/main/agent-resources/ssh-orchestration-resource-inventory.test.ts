import { describe, expect, it, vi } from 'vitest'
import type { IPtyProvider } from '../providers/pty-provider-contract'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../shared/orchestration-playbook-samples'
import type { OrchestrationPlaybookPolicyV2 } from '../../shared/orchestration-playbook-types'
import { ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY } from '../../shared/orchestration-resource-relay-contract'
import {
  buildSshOrchestrationResourceInventory,
  SshResourcePreflightCapabilityError
} from './ssh-orchestration-resource-inventory'

const EMPTY_INVENTORY = {
  entries: [],
  sources: [],
  checkedAt: '2026-08-25T10:00:00.000Z'
}

function policyV2(): OrchestrationPlaybookPolicyV2 {
  const source = structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  return {
    ...source,
    schemaVersion: 2,
    workflow: {
      ...source.workflow,
      stages: source.workflow.stages.map((stage) => ({
        ...stage,
        requiredAccess: 'read-only' as const,
        pathClaims: { read: [], write: [] },
        resourceBindings: []
      }))
    }
  }
}

describe('SSH orchestration resource inventory client', () => {
  it('requires the optional relay capability before sending policy data', async () => {
    const requestHostRpc = vi.fn(async () => ({ capabilities: [] }))

    await expect(
      buildSshOrchestrationResourceInventory({
        provider: { requestHostRpc } as unknown as IPtyProvider,
        policy: policyV2(),
        scope: { kind: 'global' },
        executionHostId: 'ssh:build-box',
        projects: []
      })
    ).rejects.toBeInstanceOf(SshResourcePreflightCapabilityError)
    expect(requestHostRpc).toHaveBeenCalledOnce()
    expect(requestHostRpc).toHaveBeenCalledWith(
      'relay.status',
      {},
      expect.objectContaining({ timeoutMs: 15_000 })
    )
  })

  it('parses a bounded relay-owned inventory after capability negotiation', async () => {
    const requestHostRpc = vi.fn(async (method: string) =>
      method === 'relay.status'
        ? { capabilities: [ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY] }
        : EMPTY_INVENTORY
    )

    await expect(
      buildSshOrchestrationResourceInventory({
        provider: { requestHostRpc } as unknown as IPtyProvider,
        policy: policyV2(),
        scope: { kind: 'project', projectId: 'project-1' },
        executionHostId: 'ssh:build-box',
        projects: [{ projectId: 'project-1', rootPath: '/srv/project' }],
        runProjectId: 'project-1'
      })
    ).resolves.toEqual(EMPTY_INVENTORY)
    expect(requestHostRpc).toHaveBeenLastCalledWith(
      'orchestration.resourcePreflight',
      expect.objectContaining({
        executionHostId: 'ssh:build-box',
        projects: [{ projectId: 'project-1', rootPath: '/srv/project' }]
      }),
      expect.objectContaining({ timeoutMs: 30_000 })
    )
  })
})
