import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ORCHESTRATION_CONTRACT_VERSION } from '../../../shared/protocol-version'
import { callRuntimeRpc, clearRuntimeCompatibilityCacheForTests } from './runtime-rpc-client'
import { createRuntimeOrchestrationMutationEnvelope } from './runtime-orchestration-mutation-envelope'

const runtimeCall = vi.fn()
const runtimeEnvironmentCall = vi.fn()

beforeEach(() => {
  clearRuntimeCompatibilityCacheForTests()
  runtimeCall.mockReset()
  runtimeEnvironmentCall.mockReset()
  vi.stubGlobal('window', {
    api: {
      runtime: { call: runtimeCall },
      runtimeEnvironments: { call: runtimeEnvironmentCall }
    }
  })
})

describe('runtime orchestration mutation envelope', () => {
  it('does not stamp read-only playbook calls', () => {
    expect(
      createRuntimeOrchestrationMutationEnvelope('agentOrchestration.playbookList', {})
    ).toEqual({})
  })

  it('adds a durable envelope to local playbook mutations', async () => {
    runtimeCall.mockResolvedValue({
      id: 'local',
      ok: true,
      result: { playbook: { id: 'playbook-1' } },
      _meta: { runtimeId: 'local-runtime' }
    })

    await callRuntimeRpc(
      { kind: 'local' },
      'agentOrchestration.playbookSave',
      { name: 'Review flow' },
      { orchestrationRequestId: 'mutation-playbook-1' }
    )

    expect(runtimeCall).toHaveBeenCalledWith({
      method: 'agentOrchestration.playbookSave',
      params: { name: 'Review flow' },
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: 'mutation-playbook-1'
    })
  })

  it('forwards the durable envelope to a remote playbook mutation', async () => {
    runtimeEnvironmentCall.mockResolvedValue({
      id: 'remote',
      ok: true,
      result: { deactivated: true },
      _meta: { runtimeId: 'remote-runtime' }
    })

    await callRuntimeRpc(
      { kind: 'environment', environmentId: 'env-1' },
      'agentOrchestration.playbookDeactivate',
      { scope: { kind: 'global' } },
      { skipCompatibilityCheck: true, orchestrationRequestId: 'mutation-playbook-2' }
    )

    expect(runtimeEnvironmentCall).toHaveBeenCalledWith({
      selector: 'env-1',
      method: 'agentOrchestration.playbookDeactivate',
      params: { scope: { kind: 'global' } },
      timeoutMs: undefined,
      expectedEnvironmentPairingRevision: undefined,
      orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
      orchestrationRequestId: 'mutation-playbook-2'
    })
  })
})
