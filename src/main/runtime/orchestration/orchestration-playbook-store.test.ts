import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../shared/orchestration-playbook-samples'
import type { OrchestrationPlaybookPolicy } from '../../../shared/orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicy } from '../../../shared/orchestration-playbook-validation'
import Database from '../../sqlite/sync-database'
import { OrchestrationDb } from './db/orchestration-db'
import { SCHEMA_VERSION } from './db/contract-constants'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function samplePolicy(index = 0): OrchestrationPlaybookPolicy {
  return structuredClone(BUILT_IN_ORCHESTRATION_PLAYBOOKS[index]!.policy)
}

describe('orchestration playbook store', () => {
  it('ships three valid Codex-led Claude and Grok templates', () => {
    expect(BUILT_IN_ORCHESTRATION_PLAYBOOKS).toHaveLength(3)
    for (const playbook of BUILT_IN_ORCHESTRATION_PLAYBOOKS) {
      expect(playbook.policy.coordinator.agent).toBe('codex')
      expect(playbook.policy.workers.map((worker) => worker.agent).sort()).toEqual([
        'claude',
        'grok'
      ])
      expect(validateOrchestrationPlaybookPolicy(playbook.policy)).toEqual([])
    }
  })

  it('resolves project assignments before Global and tracks active revisions', () => {
    const db = new OrchestrationDb(':memory:')
    const global = db.saveOrchestrationPlaybook({ name: 'Global', policy: samplePolicy(0) })
    const project = db.saveOrchestrationPlaybook({ name: 'Project', policy: samplePolicy(1) })
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: global.id })
    db.setOrchestrationPlaybookAssignment({
      scope: { kind: 'project', projectId: 'project-1' },
      playbookId: project.id
    })

    expect(db.resolveEffectiveOrchestrationPlaybook()?.playbook.id).toBe(global.id)
    expect(db.resolveEffectiveOrchestrationPlaybook({ projectId: 'project-1' })?.playbook.id).toBe(
      project.id
    )

    const updated = db.saveOrchestrationPlaybook({
      id: project.id,
      expectedRevision: project.revision,
      name: project.name,
      policy: { ...project.policy, promptGuidance: 'Updated guidance' }
    })
    expect(updated.revision).toBe(2)
    expect(
      db.getOrchestrationPlaybookAssignment({ kind: 'project', projectId: 'project-1' })
        ?.playbookRevision
    ).toBe(2)
    db.close()
  })

  it('applies manual playbooks only when a Run selects them explicitly', () => {
    const db = new OrchestrationDb(':memory:')
    const policy = samplePolicy(0)
    policy.activation = 'manual'
    const playbook = db.saveOrchestrationPlaybook({ name: 'Manual review', policy })
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: playbook.id })

    expect(db.resolveEffectiveOrchestrationPlaybook()).toBeUndefined()
    expect(
      db.resolveEffectiveOrchestrationPlaybook({
        projectId: 'project-1',
        explicitPlaybookId: playbook.id
      })
    ).toMatchObject({
      source: 'explicit',
      scope: { kind: 'project', projectId: 'project-1' },
      playbook: { id: playbook.id }
    })
    db.close()
  })

  it('keeps a Run snapshot immutable when its active playbook changes', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = db.saveOrchestrationPlaybook({
      name: 'Stable policy',
      policy: samplePolicy(0)
    })
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: playbook.id })
    const firstRun = db.createRun({
      objective: 'First',
      coordinatorHandle: 'term-1',
      coordinatorPaneKey: 'pane-1'
    })
    const firstSnapshot = db.getRunOrchestrationPolicySnapshot(firstRun.id)

    const changedPolicy = samplePolicy(0)
    changedPolicy.promptGuidance = 'New guidance'
    db.saveOrchestrationPlaybook({
      id: playbook.id,
      expectedRevision: playbook.revision,
      name: playbook.name,
      policy: changedPolicy
    })
    const secondRun = db.createRun({
      objective: 'Second',
      coordinatorHandle: 'term-2',
      coordinatorPaneKey: 'pane-2'
    })

    expect(firstSnapshot?.playbookRevision).toBe(1)
    expect(firstSnapshot?.policy.promptGuidance).not.toBe('New guidance')
    expect(db.getRunOrchestrationPolicySnapshot(secondRun.id)).toMatchObject({
      playbookRevision: 2,
      policy: { promptGuidance: 'New guidance' }
    })
    db.close()
  })

  it('clears assignments on delete without deleting historical snapshots', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = db.saveOrchestrationPlaybook({ name: 'Disposable', policy: samplePolicy(0) })
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: playbook.id })
    const run = db.createRun({
      objective: 'Snapshot',
      coordinatorHandle: 'term-1',
      coordinatorPaneKey: 'pane-1'
    })

    expect(db.deleteOrchestrationPlaybook({ id: playbook.id })).toBe(true)
    expect(db.listOrchestrationPlaybookAssignments()).toEqual([])
    expect(db.getRunOrchestrationPolicySnapshot(run.id)?.playbookId).toBe(playbook.id)
    db.close()
  })

  it('lists corrupt saved policies separately and fails closed when one is assigned', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = db.saveOrchestrationPlaybook({ name: 'Corruptible', policy: samplePolicy(0) })
    db.setOrchestrationPlaybookAssignment({ scope: { kind: 'global' }, playbookId: playbook.id })
    db.db
      .prepare('UPDATE orchestration_playbooks SET policy_json = ? WHERE id = ?')
      .run('{"schemaVersion":99}', playbook.id)

    expect(db.listOrchestrationPlaybooks()).toEqual([])
    expect(db.listUnreadableOrchestrationPlaybooks()).toEqual([
      expect.objectContaining({ id: playbook.id, errorCode: 'policy_unreadable' })
    ])
    expect(() => db.resolveEffectiveOrchestrationPlaybook()).toThrow(
      expect.objectContaining({ code: 'policy_unreadable' })
    )
    db.close()
  })

  it('rejects a policy snapshot whose stored JSON no longer matches its hash', () => {
    const db = new OrchestrationDb(':memory:')
    const playbook = db.saveOrchestrationPlaybook({
      name: 'Signed snapshot',
      policy: samplePolicy(0)
    })
    const run = db.createRun({
      objective: 'Integrity check',
      coordinatorHandle: 'term-1',
      coordinatorPaneKey: 'pane-1',
      explicitPlaybookId: playbook.id
    })
    const altered = samplePolicy(0)
    altered.promptGuidance = 'Tampered after snapshot creation'
    db.db
      .prepare('UPDATE orchestration_run_policy_snapshots SET policy_json = ? WHERE run_id = ?')
      .run(JSON.stringify(altered), run.id)

    expect(() => db.getRunOrchestrationPolicySnapshot(run.id)).toThrow(
      expect.objectContaining({ code: 'policy_unreadable' })
    )
    db.close()
  })

  it('rejects cyclic stages and undeclared workers', () => {
    const policy = samplePolicy(0)
    policy.workflow.stages = [
      { id: 'a', name: 'A', agent: 'codex', mode: 'plan', dependsOn: ['b'] },
      { id: 'b', name: 'B', agent: 'claude', mode: 'review', dependsOn: ['a'] },
      { id: 'c', name: 'C', agent: 'grok', mode: 'review', dependsOn: [] }
    ]
    policy.workers = policy.workers.filter((worker) => worker.agent !== 'grok')

    expect(validateOrchestrationPlaybookPolicy(policy).map((issue) => issue.message)).toEqual(
      expect.arrayContaining([
        '워크플로 단계 의존성에 순환 참조가 있습니다.',
        'grok 에이전트가 워커로 구성되지 않았습니다.',
        '대체 실행 에이전트 grok이(가) 워커로 구성되지 않았습니다.'
      ])
    )
  })

  it('migrates a v29 database to the playbook schema', () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-playbook-migration-'))
    temporaryDirectories.push(directory)
    const dbPath = join(directory, 'orchestration.db')
    new OrchestrationDb(dbPath).close()
    const oldDb = new Database(dbPath)
    oldDb.exec(`
      DROP TABLE orchestration_run_policy_snapshots;
      DROP TABLE orchestration_playbook_assignments;
      DROP TABLE orchestration_playbooks;
    `)
    oldDb.pragma('user_version = 29')
    oldDb.close()

    const migrated = new OrchestrationDb(dbPath)
    expect(migrated.db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION)
    const tables = migrated.db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name IN (
           'orchestration_playbooks',
           'orchestration_playbook_assignments',
           'orchestration_run_policy_snapshots'
         )`
      )
      .all() as unknown as { name: string }[]
    expect(tables.map((row) => row.name).sort()).toEqual([
      'orchestration_playbook_assignments',
      'orchestration_playbooks',
      'orchestration_run_policy_snapshots'
    ])
    migrated.close()
  })
})
