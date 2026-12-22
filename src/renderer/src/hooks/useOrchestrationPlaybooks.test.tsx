// @vitest-environment happy-dom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'
import type { OrchestrationPlaybook } from '../../../shared/orchestration-playbook-types'
import type {
  OrchestrationPlaybookCatalog,
  OrchestrationPlaybookPreview
} from '@/runtime/orchestration-playbook-client'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'

const mocks = vi.hoisted(() => ({
  activate: vi.fn(),
  clone: vi.fn(),
  deactivate: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  preview: vi.fn(),
  resolve: vi.fn(),
  save: vi.fn(),
  supports: vi.fn()
}))

vi.mock('@/runtime/orchestration-playbook-client', () => ({
  activateOrchestrationPlaybook: mocks.activate,
  cloneOrchestrationTemplate: mocks.clone,
  deactivateOrchestrationPlaybook: mocks.deactivate,
  deleteOrchestrationPlaybook: mocks.remove,
  deleteOrchestrationPlaybookV2: vi.fn(),
  getOrchestrationPlaybookSupport: mocks.supports,
  listOrchestrationPlaybooks: mocks.list,
  previewOrchestrationPlaybook: mocks.preview,
  resolveOrchestrationPlaybook: mocks.resolve,
  saveOrchestrationPlaybook: mocks.save,
  saveOrchestrationPlaybookV2: vi.fn(),
  promoteOrchestrationPlaybookV2: vi.fn(),
  activateOrchestrationPlaybookV2: vi.fn(),
  deactivateOrchestrationPlaybookV2: vi.fn()
}))

import { useOrchestrationPlaybooks } from './useOrchestrationPlaybooks'

function deferred<T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: unknown) => void
} {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((settle, fail) => {
    resolve = settle
    reject = fail
  })
  return { promise, resolve, reject }
}

function saved(id: string): OrchestrationPlaybook {
  const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]
  return {
    ...template,
    id,
    origin: 'user',
    sourceTemplateId: template.id,
    createdAt: '2026-08-24T00:00:00.000Z',
    updatedAt: '2026-08-24T00:00:00.000Z'
  }
}

function catalog(playbook: OrchestrationPlaybook): OrchestrationPlaybookCatalog {
  return {
    builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
    saved: [playbook],
    unreadable: [],
    assignments: [],
    savedV2: [],
    unreadableV2: [],
    assignmentsV2: []
  }
}

afterEach(cleanup)

describe('useOrchestrationPlaybooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.supports.mockResolvedValue({ playbooks: true, policyV2: true })
    mocks.resolve.mockResolvedValue(null)
  })

  it('keeps the editor available during a background refresh after save', async () => {
    const playbook = saved('saved-1')
    const refreshed = deferred<OrchestrationPlaybookCatalog>()
    mocks.list.mockResolvedValueOnce(catalog(playbook)).mockReturnValueOnce(refreshed.promise)
    mocks.save.mockResolvedValue({ ...playbook, revision: 2 })
    const view = renderHook(() => useOrchestrationPlaybooks({ kind: 'local' }))
    await waitFor(() => expect(view.result.current.availability).toBe('supported'))

    let savePromise!: Promise<OrchestrationPlaybook>
    act(() => {
      savePromise = view.result.current.save({
        id: playbook.id,
        expectedRevision: playbook.revision,
        name: playbook.name,
        policy: playbook.policy
      })
    })
    await act(() => Promise.resolve())
    expect(view.result.current.availability).toBe('supported')
    expect(view.result.current.busy).toBe(true)

    await act(async () => {
      refreshed.resolve(catalog({ ...playbook, revision: 2 }))
      await savePromise
    })
    expect(view.result.current.busy).toBe(false)
    expect(mocks.supports).toHaveBeenCalledTimes(1)
  })

  it('ignores a preview response from a previously selected host', async () => {
    const local = saved('local-playbook')
    const remote = saved('remote-playbook')
    const pendingPreview = deferred<OrchestrationPlaybookPreview>()
    mocks.list.mockImplementation((target: RuntimeClientTarget) =>
      Promise.resolve(catalog(target.kind === 'local' ? local : remote))
    )
    mocks.preview.mockReturnValueOnce(pendingPreview.promise)
    const view = renderHook(
      ({ target }: { target: RuntimeClientTarget }) => useOrchestrationPlaybooks(target),
      { initialProps: { target: { kind: 'local' } as RuntimeClientTarget } }
    )
    await waitFor(() => expect(view.result.current.catalog.saved[0]?.id).toBe(local.id))

    let previewPromise!: Promise<OrchestrationPlaybookPreview>
    act(() => {
      previewPromise = view.result.current.loadPreview(local.id)
    })
    view.rerender({ target: { kind: 'environment', environmentId: 'remote-1' } })
    await waitFor(() => expect(view.result.current.catalog.saved[0]?.id).toBe(remote.id))

    await act(async () => {
      pendingPreview.resolve({
        playbook: local,
        issues: [],
        coordinatorGuidance: 'stale local guidance',
        workerGuidance: { claude: '', grok: '' }
      })
      await previewPromise
    })
    expect(view.result.current.preview).toBeNull()
  })

  it('returns the refreshed catalog and rethrows a current explicit reload failure', async () => {
    const playbook = saved('saved-1')
    const latest = catalog({ ...playbook, revision: 2 })
    mocks.list.mockResolvedValueOnce(catalog(playbook)).mockResolvedValueOnce(latest)
    const view = renderHook(() => useOrchestrationPlaybooks({ kind: 'local' }))
    await waitFor(() => expect(view.result.current.availability).toBe('supported'))

    await expect(
      view.result.current.refresh({ preserveEditor: true, throwOnError: true })
    ).resolves.toEqual(latest)
    mocks.list.mockRejectedValueOnce(new Error('reload failed'))
    await expect(
      view.result.current.refresh({ preserveEditor: true, throwOnError: true })
    ).rejects.toThrow('reload failed')
    expect(view.result.current.availability).toBe('supported')
    expect(mocks.supports).toHaveBeenCalledTimes(1)
  })

  it('does not surface a reload failure after the selected host changes', async () => {
    const local = saved('local-playbook')
    const remote = saved('remote-playbook')
    const staleReload = deferred<OrchestrationPlaybookCatalog>()
    mocks.list
      .mockResolvedValueOnce(catalog(local))
      .mockReturnValueOnce(staleReload.promise)
      .mockResolvedValueOnce(catalog(remote))
    const view = renderHook(
      ({ target }: { target: RuntimeClientTarget }) => useOrchestrationPlaybooks(target),
      { initialProps: { target: { kind: 'local' } as RuntimeClientTarget } }
    )
    await waitFor(() => expect(view.result.current.catalog.saved[0]?.id).toBe(local.id))

    const reload = view.result.current.refresh({ preserveEditor: true, throwOnError: true })
    view.rerender({ target: { kind: 'environment', environmentId: 'remote-1' } })
    await waitFor(() => expect(view.result.current.catalog.saved[0]?.id).toBe(remote.id))
    staleReload.reject(new Error('stale local failure'))

    await expect(reload).resolves.toBeNull()
    expect(view.result.current.error).toBeNull()
  })
})
