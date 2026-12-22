import { afterEach, describe, expect, it } from 'vitest'
import type { RpcContext } from '../../../core'
import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'
import type { OrcaRuntimeService } from '../../../../orca-runtime'
import { createOrchestrationRpcHarness } from '../rpc-test-harness'
import { bindPlaybook, savePlaybook } from './run-policy.test-fixture'
import { mockTerminalAgent } from './terminal-agent.test-fixture'

const h = createOrchestrationRpcHarness()
let db: OrchestrationDb
let runtime: OrcaRuntimeService
let ctx: RpcContext
let runId: string | undefined

function setup(withBoundRun: boolean): void {
  ;({ db, runtime, ctx, activeRunId: runId } = h.setup(withBoundRun))
}

const createdRuns = () => db.listRuns().runs.filter((run) => run.legacy === 0)

afterEach(() => h.cleanup())

describe('run-create under a playbook', () => {
  it('rejects a playbook revision when no explicit playbook is selected', async () => {
    setup(false)
    await expect(
      h.call(
        'orchestration.runCreate',
        { objective: 'Ambiguous', from: 'term_coord', expectedPlaybookRevision: 2 },
        ctx
      )
    ).rejects.toThrow('--playbook-revision requires --playbook')
    expect(createdRuns()).toEqual([])
  })

  it.each([
    ['another agent', 'claude'],
    ['an exited terminal', null]
  ] as const)('refuses %s as the coordinator before creating the Run', async (_case, agent) => {
    setup(false)
    mockTerminalAgent(runtime, agent)
    await expect(
      h.call(
        'orchestration.runCreate',
        { objective: 'Wrong', from: 'term_coord', playbookId: savePlaybook(db).id },
        ctx
      )
    ).rejects.toMatchObject({ code: 'policy_coordinator_identity_required' })
    expect(createdRuns()).toEqual([])
  })

  it('snapshots the policy when the live coordinator matches', async () => {
    setup(false)
    mockTerminalAgent(runtime, 'codex')
    const playbook = savePlaybook(db)
    await expect(
      h.call(
        'orchestration.runCreate',
        { objective: 'Verified', from: 'term_coord', playbookId: playbook.id },
        ctx
      )
    ).resolves.toMatchObject({ policySnapshot: { playbookId: playbook.id } })
  })
})

describe('dispatch under a playbook', () => {
  it('previews the policy but refuses a dispatch that cannot verify the worker', async () => {
    setup(true)
    bindPlaybook(db, runId!)
    const task = db.createTask({ spec: 'policy-bound work' })

    await expect(
      h.call('orchestration.dispatch', { task: task.id, to: 'term_a', dryRun: true }, ctx)
    ).resolves.toMatchObject({
      preamble: expect.stringMatching(/활성 오케스트레이션 플레이북[\s\S]*코디네이터: Codex/)
    })
    await expect(
      h.call('orchestration.dispatch', { task: task.id, to: 'term_a' }, ctx)
    ).rejects.toMatchObject({ code: 'policy_worker_identity_required' })
    expect(db.getTask(task.id)?.status).toBe('ready')
  })

  it('shows the immutable policy in the dispatch preamble', async () => {
    setup(true)
    bindPlaybook(db, runId!)
    const task = db.createTask({ spec: 'review me' })
    await expect(
      h.call('orchestration.dispatchShow', { task: task.id, preamble: true }, ctx)
    ).resolves.toMatchObject({ preamble: expect.stringContaining('플레이북: Enforced · 개정 1') })
  })
})
