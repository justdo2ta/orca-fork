// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import type { OrchestrationPlaybook } from '../../../../shared/orchestration-playbook-types'
import type { SettingsProject } from './navigation/settings-project-list'
import { OrchestrationPlaybookScopePanel } from './OrchestrationPlaybookScopePanel'

afterEach(cleanup)

function saved(index: number, id: string): OrchestrationPlaybook {
  const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[index]
  return {
    ...template,
    id,
    origin: 'user',
    sourceTemplateId: template.id,
    createdAt: '2026-08-24T00:00:00.000Z',
    updatedAt: '2026-08-24T00:00:00.000Z'
  }
}

const project: SettingsProject = {
  selectionKey: 'project-1',
  representativeRepoId: 'repo-1',
  setups: [],
  project: {
    id: 'project-1',
    displayName: 'Orca fork',
    badgeColor: '#000000',
    sourceRepoIds: ['repo-1'],
    createdAt: 1,
    updatedAt: 1
  }
}

describe('OrchestrationPlaybookScopePanel', () => {
  it('disables automatic assignment for manual playbooks and exposes the CLI project id', () => {
    const manual = saved(2, 'manual-review')
    const fallback = saved(0, 'global-default')
    render(
      <OrchestrationPlaybookScopePanel
        assignments={[
          {
            scope: { kind: 'project', projectId: 'project-1' },
            playbookId: manual.id,
            playbookRevision: manual.revision,
            activatedAt: '2026-08-24T00:00:00.000Z',
            updatedAt: '2026-08-24T00:00:00.000Z'
          }
        ]}
        projects={[project]}
        playbook={manual}
        scope={{ kind: 'project', projectId: 'project-1' }}
        effective={{ source: 'global', scope: { kind: 'global' }, playbook: fallback }}
        effectiveError={null}
        busy={false}
        dirty={false}
        onScopeChange={vi.fn()}
        onActivate={vi.fn()}
        onDeactivate={vi.fn()}
      />
    )

    expect(
      (screen.getByRole('button', { name: 'Activate here' }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect(screen.getByText(/Manual playbooks can only/).textContent).toContain(
      'Manual playbooks can only'
    )
    expect(screen.getByText('--project-id project-1').textContent).toBe('--project-id project-1')
    expect(screen.getByTestId('effective-playbook').textContent).toBe(
      'Effective policy: Codex 주도 — 안전한 기능 개발 (global policy)'
    )
  })
})
