import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationPlaybookPolicySchema } from '../../../shared/orchestration-playbook-types'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'
import { validateOrchestrationPlaybookPolicyV2 } from '../../../shared/orchestration-playbook-validation'
import Database from '../../sqlite/sync-database'
import { buildRunPolicyGuidance } from './run-policy-guidance'
import { OrchestrationDb } from './db/orchestration-db'
import { SCHEMA_VERSION } from './db/contract-constants'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function saveSourceV1(db: OrchestrationDb, templateIndex = 0) {
  const template = BUILT_IN_ORCHESTRATION_PLAYBOOKS[templateIndex]!
  return db.saveOrchestrationPlaybook({
    name: template.name,
    description: template.description,
    sourceTemplateId: template.id,
    policy: structuredClone(template.policy)
  })
}

describe('orchestration playbook v2 store', () => {
  it('promotes by cloning while preserving v1 rows and old resolution', () => {
    const db = new OrchestrationDb(':memory:')
    const source = saveSourceV1(db)
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: source.id })

    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: source.id,
      expectedRevision: source.revision
    })
    db.setOrchestrationPlaybookAssignmentV2({
      scope: { kind: 'global' },
      playbookId: promoted.id,
      expectedRevision: promoted.revision
    })

    expect(promoted).toMatchObject({
      policy: { schemaVersion: 2 },
      sourceV1: { playbookId: source.id, playbookRevision: source.revision }
    })
    expect(db.getOrchestrationPlaybook(source.id)?.policy.schemaVersion).toBe(1)
    expect(db.resolveEffectiveOrchestrationPlaybook()?.playbook.id).toBe(source.id)
    expect(db.resolveEffectiveOrchestrationPlaybookAny()?.playbook.id).toBe(promoted.id)
    db.close()
  })

  it('requires compare-and-swap saves and repins active v2 assignments atomically', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db).id,
      expectedRevision: 1
    })
    db.setOrchestrationPlaybookAssignmentV2({
      scope: { kind: 'project', projectId: 'project-1' },
      playbookId: promoted.id,
      expectedRevision: 1
    })
    const updated = db.saveOrchestrationPlaybookV2({
      id: promoted.id,
      expectedRevision: 1,
      name: promoted.name,
      policy: { ...promoted.policy, promptGuidance: 'v2 revision two' }
    })

    expect(updated.revision).toBe(2)
    expect(
      db.getOrchestrationPlaybookAssignmentV2({ kind: 'project', projectId: 'project-1' })
    ).toMatchObject({ playbookRevision: 2 })
    expect(() =>
      db.saveOrchestrationPlaybookV2({
        id: promoted.id,
        expectedRevision: 1,
        name: promoted.name,
        policy: promoted.policy
      })
    ).toThrow(expect.objectContaining({ code: 'playbook_revision_conflict' }))
    db.close()
  })

  it('does not fall back to a same-scope v1 assignment behind a manual v2 assignment', () => {
    const db = new OrchestrationDb(':memory:')
    const source = saveSourceV1(db)
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: source.id })
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: source.id,
      expectedRevision: source.revision
    })
    const manual = db.saveOrchestrationPlaybookV2({
      id: promoted.id,
      expectedRevision: promoted.revision,
      name: promoted.name,
      policy: { ...promoted.policy, activation: 'manual' }
    })
    db.setOrchestrationPlaybookAssignmentV2({
      scope: { kind: 'global' },
      playbookId: manual.id,
      expectedRevision: manual.revision
    })

    expect(db.resolveEffectiveOrchestrationPlaybookAny()).toBeUndefined()
    db.close()
  })

  it('keeps unsafe v1 path guidance without promoting it into enforced v2 claims', () => {
    const db = new OrchestrationDb(':memory:')
    const source = saveSourceV1(db)
    source.policy.workers[0]!.pathRules = ['C:\\repo\\src', 'src/safe.ts']
    const updated = db.saveOrchestrationPlaybook({
      id: source.id,
      expectedRevision: source.revision,
      name: source.name,
      policy: source.policy
    })
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: updated.id,
      expectedRevision: updated.revision
    })
    const claudeStage = promoted.policy.workflow.stages.find((stage) => stage.agent === 'claude')!

    expect(promoted.policy.workers[0]!.pathRules).toEqual(['C:\\repo\\src', 'src/safe.ts'])
    expect([...claudeStage.pathClaims.read, ...claudeStage.pathClaims.write]).toEqual([
      'src/safe.ts'
    ])
    db.close()
  })

  it('rejects stale v1 lineage while creating a promoted v2 row', () => {
    const db = new OrchestrationDb(':memory:')
    const source = saveSourceV1(db)

    expect(() =>
      db.saveOrchestrationPlaybookV2({
        expectedRevision: 0,
        name: 'Stale promotion',
        sourceV1: { playbookId: source.id, playbookRevision: source.revision + 1 },
        policy: {
          ...source.policy,
          schemaVersion: 2,
          workflow: {
            ...source.policy.workflow,
            stages: source.policy.workflow.stages.map((stage) => ({
              ...stage,
              requiredAccess: 'read-only' as const,
              pathClaims: { read: [], write: [] },
              resourceBindings: []
            }))
          }
        }
      })
    ).toThrow(expect.objectContaining({ code: 'playbook_revision_conflict' }))
    expect(db.listOrchestrationPlaybooksV2()).toEqual([])
    db.close()
  })

  it('deletes an unreadable v2 row using revision-only CAS', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db).id,
      expectedRevision: 1
    })
    db.db
      .prepare('UPDATE orchestration_playbooks_v2 SET policy_json = ? WHERE id = ?')
      .run('{"schemaVersion":999}', promoted.id)

    expect(db.deleteOrchestrationPlaybookV2({ id: promoted.id, expectedRevision: 1 })).toBe(true)
    expect(db.listUnreadableOrchestrationPlaybooksV2()).toEqual([])
    db.close()
  })

  it('stores an immutable v2 Run snapshot that old v1 readers reject', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db).id,
      expectedRevision: 1
    })
    db.setOrchestrationPlaybookAssignmentV2({
      scope: { kind: 'global' },
      playbookId: promoted.id,
      expectedRevision: 1
    })
    const run = db.createRun({
      objective: 'v2 snapshot',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'tab-codex:leaf-codex'
    })
    const snapshot = db.getRunOrchestrationPolicySnapshot(run.id)!
    const raw = db.db
      .prepare(
        'SELECT policy_json, policy_schema_version FROM orchestration_run_policy_snapshots WHERE run_id = ?'
      )
      .get(run.id) as { policy_json: string; policy_schema_version: number }

    expect(snapshot).toMatchObject({
      policy: { schemaVersion: 2 },
      sourceV1: promoted.sourceV1
    })
    expect(raw.policy_schema_version).toBe(2)
    expect(OrchestrationPlaybookPolicySchema.safeParse(JSON.parse(raw.policy_json)).success).toBe(
      false
    )
    db.close()
  })

  it('requires v2 stage IDs and persists retry lineage without backfilling old rows', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db).id,
      expectedRevision: 1
    })
    const run = db.createRun({
      objective: 'stage lineage',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'tab-codex:leaf-codex',
      explicitPlaybookId: promoted.id,
      expectedPlaybookRevision: promoted.revision
    })

    expect(() => db.createTask({ runId: run.id, spec: 'missing stage' })).toThrow(
      expect.objectContaining({ code: 'policy_stage_required' })
    )
    const task = db.createTask({
      runId: run.id,
      spec: 'architecture review',
      stageId: 'architecture-review'
    })
    const snapshot = db.getRunOrchestrationPolicySnapshot(run.id)!
    const first = db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 5,
      taskId: task.id,
      startOptions: {},
      policySnapshot: snapshot,
      policyAgent: 'claude'
    })
    db.failWorkerStart(first.dispatch.id, 'agent_readiness', 'failed')
    const second = db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 5,
      taskId: task.id,
      retryOf: first.dispatch.id,
      handoffReason: 'codex-handoff',
      startOptions: {},
      policySnapshot: snapshot,
      policyAgent: 'claude'
    })

    expect(db.getTask(task.id)?.stage_id).toBe('architecture-review')
    expect(first.dispatch).toMatchObject({ attempt_index: 1, retry_of_dispatch_id: null })
    expect(second.dispatch).toMatchObject({
      attempt_index: 2,
      retry_of_dispatch_id: first.dispatch.id,
      handoff_reason: 'codex-handoff'
    })
    db.close()
  })

  it('blocks confirmed stage access and exact concurrent writer conflicts', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db, 1).id,
      expectedRevision: 1
    })
    const stages = promoted.policy.workflow.stages.map((stage) =>
      stage.id === 'backend' || stage.id === 'frontend'
        ? { ...stage, pathClaims: { ...stage.pathClaims, write: ['src/shared/config.ts'] } }
        : stage
    )
    const policy = { ...promoted.policy, workflow: { ...promoted.policy.workflow, stages } }
    const updated = db.saveOrchestrationPlaybookV2({
      id: promoted.id,
      expectedRevision: promoted.revision,
      name: promoted.name,
      policy
    })
    const run = db.createRun({
      objective: 'writer claims',
      coordinatorHandle: 'term-codex',
      coordinatorPaneKey: 'tab-codex:leaf-codex',
      explicitPlaybookId: updated.id,
      expectedPlaybookRevision: updated.revision
    })
    const backend = db.createTask({ runId: run.id, spec: 'backend', stageId: 'backend' })
    const frontend = db.createTask({ runId: run.id, spec: 'frontend', stageId: 'frontend' })
    const snapshot = db.getRunOrchestrationPolicySnapshot(run.id)!
    db.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 5,
      taskId: backend.id,
      startOptions: {},
      policySnapshot: snapshot,
      policyAgent: 'claude'
    })

    const accessConflictSnapshot = structuredClone(snapshot)
    const grok = accessConflictSnapshot.policy.workers.find((worker) => worker.agent === 'grok')!
    grok.access = 'read-only'
    expect(() =>
      db.createStartingWorkerDispatch({
        creator: { kind: 'system' },
        maxDepth: 5,
        taskId: frontend.id,
        startOptions: {},
        policySnapshot: accessConflictSnapshot,
        policyAgent: 'grok'
      })
    ).toThrow(expect.objectContaining({ code: 'policy_stage_access_conflict' }))

    expect(() =>
      db.createStartingWorkerDispatch({
        creator: { kind: 'system' },
        maxDepth: 5,
        taskId: frontend.id,
        startOptions: {},
        policySnapshot: snapshot,
        policyAgent: 'grok'
      })
    ).toThrow(expect.objectContaining({ code: 'policy_path_claim_conflict' }))
    const guidance = buildRunPolicyGuidance(snapshot, 'claude')!
    expect(guidance).toContain('쓰기 claim: src/shared/config.ts')
    expect(guidance).toContain('요구 접근: 쓰기')
    expect(guidance).not.toContain('경로 규칙:')
    expect(db.getTask(frontend.id)?.status).toBe('ready')
    db.close()
  })

  it('requires secret references for sensitive resource binding inputs', () => {
    const db = new OrchestrationDb(':memory:')
    const promoted = db.promoteOrchestrationPlaybookToV2({
      id: saveSourceV1(db).id,
      expectedRevision: 1
    })
    promoted.policy.workflow.stages[0]!.resourceBindings.push({
      id: 'deployment-mcp',
      kind: 'skill',
      selector: {
        scope: 'global',
        executionHost: { kind: 'run-host' },
        provider: 'claude',
        logicalKey: 'deployment'
      },
      required: true,
      approval: 'before-use',
      inputs: [{ name: 'api_token', value: { kind: 'literal', value: 'plaintext' } }]
    })

    expect(validateOrchestrationPlaybookPolicyV2(promoted.policy)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'workflow.stages.0.resourceBindings.0.inputs.0.value'
        })
      ])
    )
    promoted.policy.workflow.stages[0]!.resourceBindings[0]!.inputs[0]!.value = {
      kind: 'secret-ref',
      reference: 'secure-storage:deployment-token'
    }
    expect(validateOrchestrationPlaybookPolicyV2(promoted.policy)).toEqual([])

    promoted.policy.workflow.stages[0]!.resourceBindings[0]!.inputs[0] = {
      name: 'opaque_value',
      value: { kind: 'literal', value: 'ghp_abcdefghijklmnopqrstuvwxyz' }
    }
    expect(validateOrchestrationPlaybookPolicyV2(promoted.policy)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'workflow.stages.0.resourceBindings.0.inputs.0.value'
        })
      ])
    )
    expect(() =>
      db.saveOrchestrationPlaybookV2({
        id: promoted.id,
        expectedRevision: promoted.revision,
        name: promoted.name,
        policy: promoted.policy
      })
    ).toThrow(expect.objectContaining({ code: 'invalid_argument' }))
    db.close()
  })

  it('adds nullable lineage to an upstream database that never had playbooks', () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-playbook-upstream-'))
    temporaryDirectories.push(directory)
    const dbPath = join(directory, 'orchestration.db')
    const current = new OrchestrationDb(dbPath)
    const run = current.createRun({
      objective: 'upstream run',
      coordinatorHandle: 'term_coord',
      coordinatorPaneKey: 'tab_coord:leaf_coord'
    })
    const task = current.createTask({ runId: run.id, spec: 'upstream task' })
    const dispatch = current.createStartingWorkerDispatch({
      creator: { kind: 'system' },
      maxDepth: 5,
      taskId: task.id,
      startOptions: {}
    })
    current.close()

    const oldDb = new Database(dbPath)
    oldDb.exec(`
      DROP INDEX idx_tasks_run_stage;
      DROP INDEX idx_dispatch_task_attempt;
      ALTER TABLE tasks DROP COLUMN stage_id;
      ALTER TABLE dispatch_contexts DROP COLUMN attempt_index;
      ALTER TABLE dispatch_contexts DROP COLUMN handoff_reason;
      DROP TABLE orchestration_playbook_assignments_v2;
      DROP TABLE orchestration_playbooks_v2;
    `)
    oldDb.close()

    const migrated = new OrchestrationDb(dbPath)
    expect(migrated.db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION)
    expect(migrated.getTask(task.id)).toMatchObject({ stage_id: null })
    expect(migrated.getDispatchContextById(dispatch.dispatch.id)).toMatchObject({
      retry_of_dispatch_id: null,
      attempt_index: null,
      handoff_reason: null
    })
    expect(
      migrated.db
        .prepare(
          `SELECT COUNT(*) AS count FROM sqlite_master
           WHERE type = 'table' AND name IN (
             'orchestration_playbooks_v2', 'orchestration_playbook_assignments_v2'
           )`
        )
        .get()
    ).toMatchObject({ count: 2 })
    migrated.close()
  })
})
