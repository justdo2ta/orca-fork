// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamCatalog } from '../../../shared/agent-team-types'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'

const mocks = vi.hoisted(() => ({ supports: vi.fn(), list: vi.fn(), save: vi.fn() }))
vi.mock('@/runtime/agent-team-client', () => ({
  supportsAgentTeams: mocks.supports,
  listAgentTeams: mocks.list,
  saveAgentTeam: mocks.save
}))
import { useAgentTeams } from './useAgentTeams'
const empty: TeamCatalog = { teams: [], projects: [], sessions: [], providers: [] }
afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.supports.mockResolvedValue(true)
  mocks.list.mockResolvedValue(empty)
})

describe('useAgentTeams', () => {
  it('does not call V3 methods on an unsupported host', async () => {
    mocks.supports.mockResolvedValue(false)
    const hook = renderHook(() => useAgentTeams({ kind: 'local' }))
    await waitFor(() => expect(hook.result.current.status).toBe('unsupported'))
    expect(mocks.list).not.toHaveBeenCalled()
  })
  it('ignores late catalog results from a previously selected host', async () => {
    let resolve!: (value: TeamCatalog) => void
    mocks.list.mockImplementationOnce(
      () =>
        new Promise<TeamCatalog>((settle) => {
          resolve = settle
        })
    )
    const hook = renderHook(
      ({ target }: { target: RuntimeClientTarget }) => useAgentTeams(target),
      { initialProps: { target: { kind: 'local' } as RuntimeClientTarget } }
    )
    await waitFor(() => expect(mocks.list).toHaveBeenCalledOnce())
    hook.rerender({ target: { kind: 'environment', environmentId: 'remote' } })
    await waitFor(() => expect(hook.result.current.status).toBe('supported'))
    await act(async () =>
      resolve({ ...empty, projects: [{ projectId: 'stale', name: 'Stale local project' }] })
    )
    expect(hook.result.current.catalog.projects).toEqual([])
  })
})
