import { describe, expect, it } from 'vitest'
import type { ProjectHostSetup } from '../../../shared/project/project-types'
import {
  getAgentResourceSetupAvailability,
  getAgentResourceSetupRuntimeOwnerEnvironmentId
} from './agent-resource-setup-availability'

type AvailabilityState = Parameters<typeof getAgentResourceSetupAvailability>[1]

function setup(overrides: Partial<ProjectHostSetup> = {}): ProjectHostSetup {
  return {
    id: 'setup-1',
    projectId: 'project-1',
    hostId: 'local',
    repoId: 'repo-1',
    path: '/workspace/repo-1',
    displayName: 'Repo 1',
    setupState: 'ready',
    setupMethod: 'legacy-repo',
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

function state(overrides: Partial<AvailabilityState> = {}): AvailabilityState {
  return {
    runtimeStatusByEnvironmentId: new Map(),
    sshConnectionStates: new Map(),
    sshStateByEnvironment: new Map(),
    ...overrides
  }
}

describe('agent resource setup availability', () => {
  it('allows ready local setups and rejects unfinished setups', () => {
    expect(getAgentResourceSetupAvailability(setup(), state())).toEqual({ available: true })
    expect(getAgentResourceSetupAvailability(setup({ setupState: 'setting-up' }), state())).toEqual(
      { available: false, reason: 'setup-not-ready' }
    )
  })

  it('requires direct SSH to be connected', () => {
    const direct = setup({ hostId: 'ssh:ssh-1', executionHostId: 'ssh:ssh-1' })
    expect(getAgentResourceSetupAvailability(direct, state())).toEqual({
      available: false,
      reason: 'ssh-unavailable'
    })
    expect(
      getAgentResourceSetupAvailability(
        direct,
        state({
          sshConnectionStates: new Map([
            ['ssh-1', { status: 'connected' }]
          ]) as AvailabilityState['sshConnectionStates']
        })
      )
    ).toEqual({ available: true })
  })

  it('requires both the paired runtime and its nested SSH target', () => {
    const nested = setup({
      hostId: 'runtime:hub-1',
      executionHostId: 'ssh:ssh-1',
      runtimeOwnerEnvironmentId: 'hub-1'
    })
    expect(getAgentResourceSetupAvailability(nested, state())).toEqual({
      available: false,
      reason: 'runtime-unavailable'
    })

    const runtimeStatusByEnvironmentId = new Map([
      ['hub-1', { status: {} }]
    ]) as AvailabilityState['runtimeStatusByEnvironmentId']
    expect(
      getAgentResourceSetupAvailability(nested, state({ runtimeStatusByEnvironmentId }))
    ).toEqual({ available: false, reason: 'ssh-unavailable' })

    const sshStateByEnvironment = new Map([
      ['hub-1', { connectionStates: new Map([['ssh-1', { status: 'connected' }]]) }]
    ]) as AvailabilityState['sshStateByEnvironment']
    expect(
      getAgentResourceSetupAvailability(
        nested,
        state({ runtimeStatusByEnvironmentId, sshStateByEnvironment })
      )
    ).toEqual({ available: true })
    expect(getAgentResourceSetupRuntimeOwnerEnvironmentId(nested)).toBe('hub-1')
  })
})
