// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UnreadableOrchestrationPlaybook } from '../../../../shared/orchestration-playbook-types'
import { OrchestrationUnreadablePlaybooks } from './OrchestrationUnreadablePlaybooks'

afterEach(cleanup)

const unreadable: UnreadableOrchestrationPlaybook = {
  id: 'future-policy',
  name: 'Future policy',
  description: 'Needs a newer Orca',
  revision: 4,
  sourceTemplateId: null,
  errorCode: 'policy_unreadable',
  error: 'Unsupported schema version.',
  createdAt: '2026-08-24T00:00:00.000Z',
  updatedAt: '2026-08-24T00:00:00.000Z'
}

describe('OrchestrationUnreadablePlaybooks', () => {
  it('shows affected scopes and provides recovery actions', () => {
    const onClearAssignments = vi.fn()
    const onDelete = vi.fn()
    render(
      <OrchestrationUnreadablePlaybooks
        policyVersion={1}
        unreadable={[unreadable]}
        assignments={[
          {
            scope: { kind: 'global' },
            playbookId: unreadable.id,
            playbookRevision: unreadable.revision,
            activatedAt: '2026-08-24T00:00:00.000Z',
            updatedAt: '2026-08-24T00:00:00.000Z'
          }
        ]}
        busy={false}
        onClearAssignments={onClearAssignments}
        onDelete={onDelete}
      />
    )

    expect(screen.getByText('Unsupported schema version.').textContent).toBe(
      'Unsupported schema version.'
    )
    expect(screen.getByText('Assigned to: Global').textContent).toBe('Assigned to: Global')
    fireEvent.click(screen.getByRole('button', { name: 'Clear assignments' }))
    expect(onClearAssignments).toHaveBeenCalledWith(unreadable, [{ kind: 'global' }])
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledWith(unreadable)
  })
})
