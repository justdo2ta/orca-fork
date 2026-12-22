import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { OrchestrationRunResourceSnapshotInput } from '../../../shared/orchestration-run-resource-snapshot'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'
import { OrchestrationDb } from './db/orchestration-db'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function saveBoundPlaybook(db: OrchestrationDb) {
  const source = db.saveOrchestrationPlaybook({
    name: 'Resource source',
    policy: structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[0]!.policy)
  })
  const promoted = db.promoteOrchestrationPlaybookToV2({
    id: source.id,
    expectedRevision: source.revision
  })
  promoted.policy.workflow.stages[0]!.resourceBindings = [
    {
      id: 'review-skill',
      kind: 'skill',
      selector: {
        scope: 'global',
        executionHost: { kind: 'run-host' },
        provider: 'codex',
        logicalKey: 'review'
      },
      required: true,
      approval: 'inherit',
      inputs: []
    }
  ]
  return db.saveOrchestrationPlaybookV2({
    id: promoted.id,
    expectedRevision: promoted.revision,
    name: promoted.name,
    policy: promoted.policy
  })
}

function resourceSnapshot(
  overrides: Partial<OrchestrationRunResourceSnapshotInput> = {}
): OrchestrationRunResourceSnapshotInput {
  return {
    stageId: 'plan',
    bindingId: 'review-skill',
    resourceId: 'local:global:skill:codex:review',
    executionHostId: 'local',
    contentHash: 'a'.repeat(64),
    sanitizedSummary: {
      kind: 'skill',
      name: 'review',
      provider: 'codex',
      sourceHint: 'home-codex'
    },
    availability: 'available',
    checkedAt: '2026-08-25T10:00:00.000Z',
    ...overrides
  }
}

describe('orchestration Run resource snapshots', () => {
  it('stores the complete resolved set in the Run creation transaction', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const run = db.createRun({
      objective: 'Use review skill',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: [resourceSnapshot()]
    })

    expect(db.listRunResourceSnapshots(run.id)).toEqual([{ runId: run.id, ...resourceSnapshot() }])
    db.close()
  })

  it('fails closed and rolls back a bound Run without preflight snapshots', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)

    expect(() =>
      db.createRun({
        objective: 'Missing preflight',
        coordinatorHandle: 'term-codex',
        coordinatorPaneKey: 'pane-codex',
        explicitPlaybookId: playbook.id,
        expectedPlaybookRevision: playbook.revision
      })
    ).toThrow(expect.objectContaining({ code: 'resource_snapshot_required' }))
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM runs WHERE legacy = 0').get()).toEqual({
      count: 0
    })
    db.close()
  })

  it('requires every policy binding exactly once and keeps snapshots immutable', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const run = db.createRun({
      objective: 'Immutable resources',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: [resourceSnapshot()]
    })

    expect(db.snapshotRunResources(run.id, [resourceSnapshot()])).toHaveLength(1)
    expect(() =>
      db.snapshotRunResources(run.id, [resourceSnapshot({ resourceId: 'changed-resource' })])
    ).toThrow(expect.objectContaining({ code: 'resource_snapshot_conflict' }))
    expect(() => db.snapshotRunResources(run.id, [])).toThrow(
      expect.objectContaining({ code: 'resource_snapshot_binding_mismatch' })
    )
    db.close()
  })

  it('rejects mismatched summary kinds before writing any snapshot', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const mismatched = {
      ...resourceSnapshot(),
      sanitizedSummary: {
        kind: 'mcp' as const,
        serverName: 'review',
        transport: 'stdio' as const,
        status: 'enabled' as const,
        envKeys: [],
        toolNames: [],
        capabilities: []
      }
    }

    expect(() =>
      db.createRun({
        objective: 'Mismatched resources',
        coordinatorHandle: 'term-codex',
        coordinatorPaneKey: 'pane-codex',
        explicitPlaybookId: playbook.id,
        expectedPlaybookRevision: playbook.revision,
        resourceSnapshots: [mismatched]
      })
    ).toThrow(expect.objectContaining({ code: 'resource_snapshot_kind_mismatch' }))
    expect(db.db.prepare('SELECT COUNT(*) AS count FROM runs WHERE legacy = 0').get()).toEqual({
      count: 0
    })
    db.close()
  })

  it('rejects first-time snapshots after Run Tasks exist', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const run = db.createRun({
      objective: 'Late resources',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: [resourceSnapshot()]
    })
    db.db.prepare('DELETE FROM orchestration_run_resource_snapshots WHERE run_id = ?').run(run.id)
    db.createTask({ runId: run.id, stageId: 'plan', spec: 'Started planning' })

    expect(() => db.snapshotRunResources(run.id, [resourceSnapshot()])).toThrow(
      expect.objectContaining({ code: 'resource_snapshot_late' })
    )
    expect(db.listRunResourceSnapshots(run.id)).toEqual([])
    db.close()
  })

  it('clears resource snapshots with resetAll', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const run = db.createRun({
      objective: 'Reset resources',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: [resourceSnapshot()]
    })

    db.resetAll()

    expect(db.listRunResourceSnapshots(run.id)).toEqual([])
    db.close()
  })

  it('preserves immutable resource snapshots when only Tasks are reset', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = saveBoundPlaybook(db)
    const run = db.createRun({
      objective: 'Reset Tasks only',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'pane-codex',
      explicitPlaybookId: playbook.id,
      expectedPlaybookRevision: playbook.revision,
      resourceSnapshots: [resourceSnapshot()]
    })

    db.resetTasks()

    expect(db.listRunResourceSnapshots(run.id)).toHaveLength(1)
    db.close()
  })

  it('additively creates the snapshot table for an existing v31 database', () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-resource-snapshot-'))
    temporaryDirectories.push(directory)
    const databasePath = join(directory, 'orchestration.db')
    const first = new OrchestrationDb(databasePath)
    first.db.exec('DROP TABLE orchestration_run_resource_snapshots')
    first.close()

    const reopened = new OrchestrationDb(databasePath)

    expect(
      reopened.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orchestration_run_resource_snapshots'"
        )
        .get()
    ).toEqual({ name: 'orchestration_run_resource_snapshots' })
    reopened.close()
  })
})
