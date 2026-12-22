import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindPlaybook, savePlaybook } from '../../runs/run-policy.test-fixture'
import { mockTerminalAgent } from '../../runs/terminal-agent.test-fixture'
import {
  createWorkerReleaseFixture,
  type WorkerReleaseFixture
} from '../release/worker-release.test-fixture'

const READ_ONLY_ROLE = /활성 오케스트레이션 플레이북[\s\S]*접근 모드: 읽기 전용/

let f: WorkerReleaseFixture

function setup(maxParallel?: number) {
  f = createWorkerReleaseFixture()
  bindPlaybook(f.db, f.activeRunId, maxParallel)
  return f.db.createTask({ spec: 'governed work', runId: f.activeRunId })
}

const start = (task: string, params: Record<string, unknown>) =>
  f.call('orchestration.workerStart', { task, from: 'term_coord', ...params })

function expectNothingStarted(taskId: string): void {
  expect(f.runtime.createTerminal).not.toHaveBeenCalled()
  expect(f.db.getDispatchContext(taskId)).toBeUndefined()
  expect(f.db.getTask(taskId)?.status).toBe('ready')
}

afterEach(() => {
  f.db.close()
  vi.restoreAllMocks()
})

describe('worker-start under a playbook', () => {
  it('refuses a worker outside the saved allowlist before creating resources', async () => {
    const task = setup()
    await expect(start(task.id, { agent: 'codex' })).rejects.toMatchObject({
      code: 'policy_worker_not_allowed'
    })
    expectNothingStarted(task.id)
  })

  it('fails closed when the Run snapshot is unreadable', async () => {
    const task = setup()
    f.db.db
      .prepare('UPDATE orchestration_run_policy_snapshots SET policy_hash = ? WHERE run_id = ?')
      .run('invalid-hash', f.activeRunId)
    await expect(start(task.id, { agent: 'claude' })).rejects.toMatchObject({
      code: 'policy_unreadable'
    })
    expectNothingStarted(task.id)
  })

  it('refuses a connected server, which cannot enforce the policy', async () => {
    const task = setup()
    await expect(start(task.id, { agent: 'claude', on: 'server-1' })).rejects.toMatchObject({
      code: 'policy_remote_capability_required'
    })
    expectNothingStarted(task.id)
  })

  it('holds the parallel limit', async () => {
    const task = setup(1)
    const active = f.db.createTask({ spec: 'already active', runId: f.activeRunId })
    const { dispatch } = f.db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 5,
      taskId: active.id,
      startOptions: {}
    })
    await expect(start(task.id, { agent: 'claude' })).rejects.toMatchObject({
      code: 'policy_parallel_limit',
      data: { blockingDispatchIds: [dispatch.id] }
    })
    expectNothingStarted(task.id)
  })

  it('gives a new worker its role from the policy', async () => {
    const task = setup()
    await expect(start(task.id, { agent: 'claude' })).resolves.toMatchObject({ state: 'ready' })
    expect(vi.mocked(f.runtime.sendTerminalAgentPrompt).mock.calls[0]?.[1]).toMatch(READ_ONLY_ROLE)
  })

  it('judges a reused terminal by the agent running in it', async () => {
    const task = setup()
    mockTerminalAgent(f.runtime, 'claude')
    await expect(start(task.id, { terminal: 'term_worker' })).resolves.toMatchObject({
      state: 'ready'
    })
    expect(vi.mocked(f.runtime.sendTerminalAgentPrompt).mock.calls[0]?.[1]).toMatch(READ_ONLY_ROLE)
  })

  it('refuses a reused terminal whose agent is unknown', async () => {
    const task = setup()
    vi.mocked(f.runtime.isTerminalRunningAgent).mockResolvedValue(true)
    await expect(start(task.id, { terminal: 'term_worker' })).rejects.toMatchObject({
      code: 'policy_worker_identity_required',
      message: expect.stringContaining('--terminal을 제거')
    })
    expectNothingStarted(task.id)
  })

  it('does not create an ungoverned Run while a Global playbook is active', async () => {
    f = createWorkerReleaseFixture()
    const playbook = savePlaybook(f.db)
    f.db.setOrchestrationPlaybookAssignment({
      playbookId: playbook.id,
      expectedRevision: playbook.revision,
      scope: { kind: 'global' }
    })
    vi.mocked(f.runtime.getTerminalPaneKey).mockReturnValue('tab_new:leaf_new')
    await expect(
      f.call('orchestration.workerStart', {
        spec: 'implicit run',
        from: 'term_new',
        agent: 'claude'
      })
    ).rejects.toMatchObject({ code: 'policy_run_create_required' })
    expect(f.runtime.createTerminal).not.toHaveBeenCalled()
  })
})
