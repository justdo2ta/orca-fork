// @vitest-environment happy-dom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import type {
  OrchestrationPlaybook,
  OrchestrationPlaybookV2
} from '../../../../shared/orchestration-playbook-types'
import { OrchestrationPlaybookManager } from './OrchestrationPlaybookManager'

const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]
const saved: OrchestrationPlaybook = {
  ...template,
  id: 'saved-1',
  origin: 'user',
  sourceTemplateId: template.id,
  createdAt: '2026-08-24T00:00:00.000Z',
  updatedAt: '2026-08-24T00:00:00.000Z'
}
const savedV2: OrchestrationPlaybookV2 = {
  ...saved,
  id: 'saved-v2',
  sourceV1: { playbookId: saved.id, playbookRevision: saved.revision },
  policy: {
    ...saved.policy,
    schemaVersion: 2,
    workflow: {
      ...saved.policy.workflow,
      stages: saved.policy.workflow.stages.map((stage) => ({
        ...stage,
        requiredAccess: 'read-only' as const,
        pathClaims: { read: [], write: [] },
        resourceBindings: []
      }))
    }
  }
}

const mocks = vi.hoisted(() => ({
  activate: vi.fn(),
  clearPreview: vi.fn(),
  cloneTemplate: vi.fn(),
  deactivate: vi.fn(),
  loadPreview: vi.fn(),
  resolve: vi.fn(),
  refresh: vi.fn(),
  remove: vi.fn(),
  removeUnreadable: vi.fn(),
  removeUnreadableV2: vi.fn(),
  deactivateMany: vi.fn(),
  deactivateManyV2: vi.fn(),
  save: vi.fn(),
  saveV2: vi.fn(),
  promoteV2: vi.fn(),
  activateV2: vi.fn(),
  deactivateV2: vi.fn(),
  removeV2: vi.fn(),
  confirm: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  controller: null as Record<string, unknown> | null
}))

vi.mock('@/hooks/useOrchestrationPlaybooks', () => ({
  useOrchestrationPlaybooks: () => mocks.controller
}))

vi.mock('@/hooks/useOrchestrationPlaybookRuntimeTarget', () => ({
  useOrchestrationPlaybookRuntimeTarget: () => ({
    options: [{ key: 'local', name: null, target: { kind: 'local' } }],
    selectedKey: 'local',
    setSelectedKey: vi.fn(),
    target: { kind: 'local' },
    resolved: true
  })
}))

vi.mock('@/components/dismiss/confirmation/confirmation-dialog-context', () => ({
  useConfirmationDialog: () => mocks.confirm
}))

vi.mock('@/store', async () => ({
  useAppStore: (await import('zustand')).create(() => ({ repos: [] }))
}))

vi.mock('sonner', () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError }
}))

let root: Root | null = null
let container: HTMLDivElement | null = null

async function renderManager(): Promise<HTMLDivElement> {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(<OrchestrationPlaybookManager />)
  })
  return container
}

function button(label: string): HTMLButtonElement | undefined {
  return Array.from(container?.querySelectorAll('button') ?? []).find(
    (candidate) => candidate.textContent?.trim() === label
  )
}

describe('OrchestrationPlaybookManager', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    vi.clearAllMocks()
    mocks.activate.mockResolvedValue({})
    mocks.cloneTemplate.mockResolvedValue(saved)
    mocks.loadPreview.mockResolvedValue({})
    mocks.remove.mockResolvedValue(true)
    mocks.deactivate.mockResolvedValue(true)
    mocks.save.mockResolvedValue(saved)
    mocks.saveV2.mockResolvedValue(savedV2)
    mocks.promoteV2.mockResolvedValue(savedV2)
    mocks.resolve.mockResolvedValue(undefined)
    mocks.confirm.mockResolvedValue(true)
    mocks.refresh.mockResolvedValue({
      builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
      saved: [saved],
      unreadable: [],
      assignments: [],
      savedV2: [],
      unreadableV2: [],
      assignmentsV2: []
    })
    mocks.controller = {
      availability: 'supported',
      busy: false,
      supportsPolicyV2: true,
      catalog: {
        builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
        saved: [saved],
        unreadable: [],
        assignments: [],
        savedV2: [],
        unreadableV2: [],
        assignmentsV2: []
      },
      error: null,
      effective: null,
      effectiveError: null,
      preview: null,
      targetKey: 'local',
      activate: mocks.activate,
      clearPreview: mocks.clearPreview,
      cloneTemplate: mocks.cloneTemplate,
      deactivate: mocks.deactivate,
      deactivateMany: mocks.deactivateMany,
      deactivateManyV2: mocks.deactivateManyV2,
      loadPreview: mocks.loadPreview,
      refresh: mocks.refresh,
      remove: mocks.remove,
      removeUnreadable: mocks.removeUnreadable,
      removeUnreadableV2: mocks.removeUnreadableV2,
      resolve: mocks.resolve,
      save: mocks.save,
      saveV2: mocks.saveV2,
      promoteV2: mocks.promoteV2,
      activateV2: mocks.activateV2,
      deactivateV2: mocks.deactivateV2,
      removeV2: mocks.removeV2
    }
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    container?.remove()
    root = null
    container = null
  })

  it('shows three Codex-led samples and the enforced priority order', async () => {
    const rendered = await renderManager()

    for (const sample of BUILT_IN_ORCHESTRATION_PLAYBOOKS) {
      expect(rendered.textContent).toContain(sample.name)
    }
    expect(rendered.textContent).toContain(
      'Explicit Run›Project playbook›Global playbook›repository and agent defaults'
    )
    expect(rendered.textContent).toContain('Coordinator')
    expect(rendered.textContent).toContain('Codex')
  })

  it('clones a sample and activates or previews the selected saved playbook', async () => {
    await renderManager()

    await act(async () => button('Customize sample')?.click())
    expect(mocks.cloneTemplate).toHaveBeenCalledWith(template.id)

    await act(async () => button('Activate here')?.click())
    expect(mocks.activate).toHaveBeenCalledWith(saved, { kind: 'global' })

    await act(async () => button('Preview')?.click())
    expect(mocks.loadPreview).toHaveBeenCalledWith(saved.id)
  })

  it('shows mutation failures at the action point', async () => {
    mocks.activate.mockRejectedValueOnce(new Error('Playbook revision changed. Reload first.'))
    await renderManager()

    await act(async () => {
      button('Activate here')?.click()
      await Promise.resolve()
    })

    expect(mocks.toastError).toHaveBeenCalledWith('Playbook revision changed. Reload first.')
  })

  it('reloads the latest saved revision through a visible editor action', async () => {
    const latest = { ...saved, revision: saved.revision + 1 }
    mocks.refresh.mockResolvedValueOnce({
      builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
      saved: [latest],
      unreadable: [],
      assignments: []
    })
    await renderManager()

    await act(async () => {
      button('Reload saved version')?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mocks.refresh).toHaveBeenCalledWith({ preserveEditor: true, throwOnError: true })
    expect(mocks.clearPreview).toHaveBeenCalled()
    expect(mocks.toastSuccess).toHaveBeenCalledWith('Latest saved revision loaded.')
  })

  it('keeps a dirty draft when reload confirmation is declined', async () => {
    mocks.confirm.mockResolvedValueOnce(false)
    await renderManager()
    const input = container?.querySelector<HTMLInputElement>('input[aria-label="Playbook name"]')
    expect(input).toBeTruthy()

    await act(async () => {
      if (input) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          input,
          'Unsaved name'
        )
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })
    await act(async () => {
      button('Reload saved version')?.click()
      await Promise.resolve()
    })

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Reload the saved version?' })
    )
    expect(mocks.refresh).not.toHaveBeenCalled()
    expect(input?.value).toBe('Unsaved name')
  })

  it('creates a new editable playbook from the safe default', async () => {
    await renderManager()

    await act(async () => button('New playbook')?.click())
    expect(
      container?.querySelector<HTMLInputElement>('input[aria-label="Playbook name"]')?.value
    ).toBe('Untitled Codex playbook')

    await act(async () => button('Save changes')?.click())
    expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Untitled Codex playbook',
        sourceTemplateId: template.id,
        policy: expect.objectContaining({
          coordinator: expect.objectContaining({ agent: 'codex' })
        })
      })
    )
  })

  it('discloses assignment cleanup before deleting a saved playbook', async () => {
    const controller = mocks.controller as {
      catalog: { assignments: unknown[] }
    }
    controller.catalog.assignments = [
      {
        scope: { kind: 'global' },
        playbookId: saved.id,
        playbookRevision: saved.revision,
        activatedAt: '2026-08-24T00:00:00.000Z',
        updatedAt: '2026-08-24T00:00:00.000Z'
      }
    ]
    await renderManager()

    await act(async () => {
      button('Delete')?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining('also removes 1 scope assignments'),
        confirmVariant: 'destructive'
      })
    )
    expect(mocks.remove).toHaveBeenCalledWith(saved)
  })

  it('confirms host-wide impact before deactivating the global policy', async () => {
    const controller = mocks.controller as {
      catalog: { assignments: unknown[] }
    }
    controller.catalog.assignments = [
      {
        scope: { kind: 'global' },
        playbookId: saved.id,
        playbookRevision: saved.revision,
        activatedAt: '2026-08-24T00:00:00.000Z',
        updatedAt: '2026-08-24T00:00:00.000Z'
      }
    ]
    await renderManager()

    await act(async () => {
      button('Deactivate global policy')?.click()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Deactivate the global policy?',
        description: expect.stringContaining('All projects on this host')
      })
    )
    expect(mocks.deactivate).toHaveBeenCalledWith({ kind: 'global' })
  })

  it('edits and saves a structured stage resource on a v2 playbook', async () => {
    const controller = mocks.controller as {
      catalog: { saved: OrchestrationPlaybook[]; savedV2: OrchestrationPlaybookV2[] }
    }
    controller.catalog.saved = []
    controller.catalog.savedV2 = [savedV2]
    await renderManager()

    await act(async () => button('Add Skill manually')?.click())
    const resourceName = container?.querySelector<HTMLInputElement>(
      'input[aria-label="Resource name"]'
    )
    expect(resourceName).toBeTruthy()
    await act(async () => {
      if (resourceName) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          resourceName,
          'review'
        )
        resourceName.dispatchEvent(new Event('input', { bubbles: true }))
      }
    })
    await act(async () => button('Save changes')?.click())

    expect(mocks.saveV2).toHaveBeenCalledWith(
      expect.objectContaining({
        id: savedV2.id,
        expectedRevision: savedV2.revision,
        policy: expect.objectContaining({
          schemaVersion: 2,
          workflow: expect.objectContaining({
            stages: expect.arrayContaining([
              expect.objectContaining({
                resourceBindings: expect.arrayContaining([
                  expect.objectContaining({
                    kind: 'skill',
                    selector: expect.objectContaining({
                      provider: 'codex',
                      logicalKey: 'review'
                    })
                  })
                ])
              })
            ])
          })
        })
      })
    )
  })
})
