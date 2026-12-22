import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY,
  ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY
} from '../../../shared/orchestration/orchestration-runtime-capabilities'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'

const mocks = vi.hoisted(() => ({
  call: vi.fn(),
  supports: vi.fn()
}))

vi.mock('./rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: mocks.call }))
vi.mock('./rpc/compatibility/runtime-capability-proof', () => ({
  runtimeEnvironmentSupportsCapability: mocks.supports
}))

import {
  activateOrchestrationPlaybook,
  getOrchestrationPlaybookSupport,
  listOrchestrationPlaybooks,
  listOrchestrationResourcePickerEntries,
  resolveOrchestrationPlaybook,
  saveOrchestrationPlaybook,
  supportsOrchestrationPlaybooks
} from './orchestration-playbook-client'

describe('orchestration playbook runtime client', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('checks local and remote capabilities on their owning runtime', async () => {
    mocks.call.mockResolvedValueOnce({
      capabilities: [ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY]
    })
    await expect(supportsOrchestrationPlaybooks({ kind: 'local' })).resolves.toBe(true)
    expect(mocks.call).toHaveBeenCalledWith({ kind: 'local' }, 'status.get')

    mocks.supports.mockResolvedValueOnce(false)
    await expect(
      supportsOrchestrationPlaybooks({ kind: 'environment', environmentId: 'runtime-1' })
    ).resolves.toBe(false)
    expect(mocks.supports).toHaveBeenCalledWith(
      'runtime-1',
      ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY
    )
  })

  it('sends revision-guarded saves and scoped activation through agentOrchestration RPC', async () => {
    const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]
    const saved = {
      ...template,
      id: 'saved-1',
      origin: 'user' as const,
      sourceTemplateId: template.id,
      createdAt: '2026-08-24T00:00:00.000Z',
      updatedAt: '2026-08-24T00:00:00.000Z'
    }
    mocks.call.mockResolvedValueOnce({ playbook: saved }).mockResolvedValueOnce({
      assignment: {
        scope: { kind: 'project', projectId: 'project-1' },
        playbookId: saved.id,
        playbookRevision: 1
      }
    })

    await saveOrchestrationPlaybook(
      { kind: 'local' },
      {
        id: saved.id,
        expectedRevision: 1,
        name: saved.name,
        policy: saved.policy
      }
    )
    await activateOrchestrationPlaybook({ kind: 'local' }, saved, {
      kind: 'project',
      projectId: 'project-1'
    })

    expect(mocks.call).toHaveBeenNthCalledWith(
      1,
      { kind: 'local' },
      'agentOrchestration.playbookSave',
      expect.objectContaining({ id: saved.id, expectedRevision: 1 }),
      { orchestrationRequestId: expect.any(String) }
    )
    expect(mocks.call).toHaveBeenNthCalledWith(
      2,
      { kind: 'local' },
      'agentOrchestration.playbookActivate',
      expect.objectContaining({
        id: saved.id,
        expectedRevision: 1,
        scope: { kind: 'project', projectId: 'project-1' }
      }),
      { orchestrationRequestId: expect.any(String) }
    )
  })

  it('detects policy v2 and defaults optional catalog fields from older hosts', async () => {
    mocks.call
      .mockResolvedValueOnce({
        capabilities: [
          ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY,
          ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY
        ]
      })
      .mockResolvedValueOnce({
        builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
        saved: [],
        unreadable: [],
        assignments: []
      })

    await expect(getOrchestrationPlaybookSupport({ kind: 'local' })).resolves.toEqual({
      playbooks: true,
      policyV2: true
    })
    await expect(listOrchestrationPlaybooks({ kind: 'local' })).resolves.toMatchObject({
      savedV2: [],
      unreadableV2: [],
      assignmentsV2: []
    })
  })

  it('routes picker searches and cancellation to the owning runtime', async () => {
    const controller = new AbortController()
    mocks.call.mockResolvedValueOnce({
      status: 'ready',
      entries: [],
      checkedAt: '2026-08-25T00:00:00.000Z'
    })

    await listOrchestrationResourcePickerEntries(
      { kind: 'environment', environmentId: 'runtime-1' },
      { scope: 'global', kind: 'skill', limit: 20 },
      controller.signal
    )

    expect(mocks.call).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'runtime-1' },
      'agentOrchestration.resourcePickerList',
      { scope: 'global', kind: 'skill', limit: 20 },
      { signal: controller.signal }
    )
  })

  it('asks the owning runtime to resolve project fallback and manual activation semantics', async () => {
    mocks.call.mockResolvedValueOnce({ effective: null })

    await expect(
      resolveOrchestrationPlaybook({ kind: 'environment', environmentId: 'runtime-1' }, 'project-1')
    ).resolves.toBeNull()

    expect(mocks.call).toHaveBeenCalledWith(
      { kind: 'environment', environmentId: 'runtime-1' },
      'agentOrchestration.playbookResolve',
      { projectId: 'project-1' }
    )
  })
})
