// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OrchestrationResourcePicker } from './OrchestrationResourcePicker'

const listEntries = vi.hoisted(() => vi.fn())

vi.mock('@/runtime/orchestration-playbook-client', () => ({
  listOrchestrationResourcePickerEntries: listEntries
}))

afterEach(cleanup)

describe('OrchestrationResourcePicker', () => {
  it('connects an available descriptor returned by the selected policy host', async () => {
    const descriptor = {
      id: 'resource-1',
      logicalKey: 'review',
      kind: 'skill' as const,
      scope: 'project' as const,
      projectId: 'project-1',
      executionHostId: 'local',
      provider: 'codex',
      displayName: 'Review Skill',
      sourceHint: 'repo-codex-skills',
      relativePath: '.codex/skills/review/SKILL.md',
      contentHash: null,
      modifiedAt: 1,
      availability: 'available' as const,
      evidence: 'skill-discovery' as const
    }
    listEntries.mockResolvedValue({
      status: 'ready',
      entries: [
        {
          descriptor,
          sanitizedSummary: {
            kind: 'skill',
            name: 'Review Skill',
            provider: 'codex',
            sourceHint: 'repo-codex-skills'
          }
        }
      ],
      checkedAt: '2026-08-25T00:00:00.000Z'
    })
    const onSelect = vi.fn()
    render(
      <OrchestrationResourcePicker
        target={{ kind: 'local' }}
        projectId="project-1"
        onSelect={onSelect}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Find resource' }))
    await waitFor(() => expect(screen.getByText('Review Skill')).toBeTruthy())
    await act(async () => fireEvent.click(screen.getByText('Review Skill')))

    expect(listEntries).toHaveBeenCalledWith(
      { kind: 'local' },
      { scope: 'project', projectId: 'project-1', kind: 'skill', limit: 500 },
      expect.any(AbortSignal)
    )
    expect(onSelect).toHaveBeenCalledWith(descriptor)
  })

  it('shows unverifiable without claiming the resource is missing', async () => {
    listEntries.mockResolvedValue({
      status: 'unverifiable',
      entries: [],
      message: 'The execution host cannot be contacted.',
      checkedAt: '2026-08-25T00:00:00.000Z'
    })
    render(<OrchestrationResourcePicker target={{ kind: 'local' }} onSelect={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Find resource' }))

    await waitFor(() =>
      expect(screen.getByText('The execution host cannot be contacted.')).toBeTruthy()
    )
    expect(screen.queryByText('No matching resources were found on this host.')).toBeNull()
  })
})
