import { describe, expect, it, vi } from 'vitest'
import { ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY } from '../../../shared/orchestration/orchestration-runtime-capabilities'
import type { CommandHandler } from '../../dispatch/dispatch'
import { resolveRunPlaybookSelection } from './run-playbook-selection'

type Client = Parameters<CommandHandler>[0]['client']

function select(flags: Record<string, string>, capabilities: string[] = []) {
  const call = vi.fn(async () => ({ result: { capabilities } }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the selection only calls status.get.
  const client = { call } as unknown as Client
  return {
    call,
    selection: resolveRunPlaybookSelection({ flags: new Map(Object.entries(flags)), client })
  }
}

describe('run-create playbook selection', () => {
  it('passes the project, playbook and revision to a host that supports them', async () => {
    const { selection } = select(
      { 'project-id': 'project-1', playbook: 'playbook-1', 'playbook-revision': '3' },
      [ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY]
    )
    await expect(selection).resolves.toEqual({
      projectId: 'project-1',
      playbookId: 'playbook-1',
      expectedPlaybookRevision: 3
    })
  })

  it('stops when an older host would drop the selection and run without a policy', async () => {
    const { selection } = select({ 'project-id': 'project-1' })
    await expect(selection).rejects.toMatchObject({ code: 'incompatible_runtime' })
  })

  it('rejects a revision without a playbook before any call', async () => {
    const { call, selection } = select({ 'playbook-revision': '3' })
    await expect(selection).rejects.toMatchObject({ code: 'invalid_argument' })
    expect(call).not.toHaveBeenCalled()
  })
})
