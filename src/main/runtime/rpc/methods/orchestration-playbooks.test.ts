import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eraseRpcMethods, isStreamingMethod, type RpcContext } from '../core'
import { AGENT_ORCHESTRATION_METHODS } from './agent-orchestration-methods'
import type { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { createOrchestrationRpcHarness } from './orchestration/rpc-test-harness'

describe('agent orchestration playbook RPC methods', () => {
  const h = createOrchestrationRpcHarness()
  let db: OrchestrationDb
  let runtime: OrcaRuntimeService
  let ctx: RpcContext

  beforeEach(() => {
    ;({ db, runtime, ctx } = h.setup())
  })

  afterEach(() => {
    h.cleanup()
  })

  async function call(name: string, params: Record<string, unknown> = {}) {
    const method = eraseRpcMethods(AGENT_ORCHESTRATION_METHODS).find((entry) => entry.name === name)
    if (!method || isStreamingMethod(method)) {
      throw new Error(`Method not found: ${name}`)
    }
    return method.handler(method.params?.parse(params), ctx)
  }

  it('lists exactly three built-in Codex-led templates', async () => {
    const result = (await call('agentOrchestration.playbookList')) as {
      builtIn: { id: string; policy: { coordinator: { agent: string } } }[]
      saved: unknown[]
      unreadable: unknown[]
      assignments: unknown[]
    }

    expect(result.builtIn).toHaveLength(3)
    expect(result.builtIn.every((entry) => entry.policy.coordinator.agent === 'codex')).toBe(true)
    expect(result.saved).toEqual([])
    expect(result.unreadable).toEqual([])
    expect(result.assignments).toEqual([])
  })

  it('clones, edits, and previews a built-in template', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery',
      name: 'My safe delivery'
    })) as { playbook: { id: string; name: string; revision: number; policy: unknown } }

    const saved = (await call('agentOrchestration.playbookSave', {
      id: cloned.playbook.id,
      expectedRevision: cloned.playbook.revision,
      name: 'My reviewed delivery',
      description: 'Project policy',
      policy: cloned.playbook.policy
    })) as { playbook: { id: string; name: string; revision: number } }
    const preview = (await call('agentOrchestration.playbookPreview', {
      id: saved.playbook.id
    })) as { issues: unknown[]; coordinatorGuidance: string; workerGuidance: { claude: string } }

    expect(saved.playbook).toMatchObject({ name: 'My reviewed delivery', revision: 2 })
    expect(preview.issues).toEqual([])
    expect(preview.coordinatorGuidance).toContain('코디네이터: Codex')
    expect(preview.workerGuidance.claude).toContain('할당 역할:')
  })

  it('promotes, edits, activates, and resolves a v2 playbook separately from v1', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery'
    })) as { playbook: { id: string; revision: number } }
    const promoted = (await call('agentOrchestration.playbookPromoteV2', {
      id: cloned.playbook.id,
      expectedRevision: cloned.playbook.revision
    })) as {
      playbook: { id: string; revision: number; name: string; policy: Record<string, unknown> }
    }
    const saved = (await call('agentOrchestration.playbookSaveV2', {
      id: promoted.playbook.id,
      expectedRevision: promoted.playbook.revision,
      name: promoted.playbook.name,
      policy: { ...promoted.playbook.policy, promptGuidance: 'v2 RPC edit' }
    })) as { playbook: { id: string; revision: number } }
    await call('agentOrchestration.playbookActivateV2', {
      id: saved.playbook.id,
      expectedRevision: saved.playbook.revision,
      scope: { kind: 'global' }
    })

    const resolved = (await call('agentOrchestration.playbookResolve')) as {
      effective: { playbook: { id: string; policy: { schemaVersion: number } } }
    }
    const listed = (await call('agentOrchestration.playbookList')) as {
      saved: { id: string }[]
      savedV2: { id: string }[]
      assignmentsV2: unknown[]
    }

    expect(resolved.effective.playbook).toMatchObject({
      id: saved.playbook.id,
      policy: { schemaVersion: 2 }
    })
    expect(listed.saved).toContainEqual(expect.objectContaining({ id: cloned.playbook.id }))
    expect(listed.savedV2).toContainEqual(expect.objectContaining({ id: saved.playbook.id }))
    expect(listed.assignmentsV2).toHaveLength(1)
  })

  it('can clear a saved playbook source-template association', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery'
    })) as {
      playbook: {
        id: string
        name: string
        revision: number
        sourceTemplateId: string | null
        policy: unknown
      }
    }

    const saved = (await call('agentOrchestration.playbookSave', {
      id: cloned.playbook.id,
      expectedRevision: cloned.playbook.revision,
      name: cloned.playbook.name,
      sourceTemplateId: null,
      policy: cloned.playbook.policy
    })) as { playbook: { sourceTemplateId: string | null } }

    expect(cloned.playbook.sourceTemplateId).toBe('builtin-safe-feature-delivery')
    expect(saved.playbook.sourceTemplateId).toBeNull()
  })

  it('resolves Project before Global and supports deactivation', async () => {
    const global = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery',
      name: 'Global'
    })) as { playbook: { id: string; revision: number } }
    const project = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-parallel-sprint',
      name: 'Project'
    })) as { playbook: { id: string; revision: number } }
    await call('agentOrchestration.playbookActivate', {
      id: global.playbook.id,
      expectedRevision: global.playbook.revision,
      scope: { kind: 'global' }
    })
    await call('agentOrchestration.playbookActivate', {
      id: project.playbook.id,
      expectedRevision: project.playbook.revision,
      scope: { kind: 'project', projectId: 'project-1' }
    })

    const resolved = (await call('agentOrchestration.playbookResolve', {
      projectId: 'project-1'
    })) as { effective: { source: string; playbook: { id: string } } }
    expect(resolved.effective).toMatchObject({
      source: 'project',
      playbook: { id: project.playbook.id }
    })

    await call('agentOrchestration.playbookDeactivate', {
      scope: { kind: 'project', projectId: 'project-1' }
    })
    const fallback = (await call('agentOrchestration.playbookResolve', {
      projectId: 'project-1'
    })) as { effective: { source: string; playbook: { id: string } } }
    expect(fallback.effective).toMatchObject({
      source: 'global',
      playbook: { id: global.playbook.id }
    })
  })

  it('rejects stale revisions and preserves the current record', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-release-review-recovery'
    })) as { playbook: { id: string; name: string; revision: number; policy: unknown } }
    await call('agentOrchestration.playbookSave', {
      id: cloned.playbook.id,
      expectedRevision: 1,
      name: cloned.playbook.name,
      policy: cloned.playbook.policy
    })

    await expect(
      call('agentOrchestration.playbookSave', {
        id: cloned.playbook.id,
        expectedRevision: 1,
        name: 'Stale overwrite',
        policy: cloned.playbook.policy
      })
    ).rejects.toMatchObject({
      code: 'playbook_revision_conflict',
      message: expect.stringContaining('changed from revision 1 to 2')
    })
    expect(db.getOrchestrationPlaybook(cloned.playbook.id)?.name).not.toBe('Stale overwrite')
  })

  it('returns a typed error for an unknown built-in template', async () => {
    await expect(
      call('agentOrchestration.playbookCloneTemplate', { templateId: 'builtin-missing' })
    ).rejects.toMatchObject({ code: 'playbook_template_not_found' })
  })
  it('returns an immutable policy snapshot for a Run', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery'
    })) as { playbook: { id: string; revision: number } }
    const run = db.getCurrentRunForPane(h.coordinatorPaneKey)!
    db.snapshotRunOrchestrationPolicy({
      runId: run.id,
      explicitPlaybookId: cloned.playbook.id
    })

    const shown = (await call('agentOrchestration.runPolicyShow', { runId: run.id })) as {
      snapshot: { runId: string; playbookId: string; policyHash: string }
    }
    expect(shown.snapshot).toMatchObject({ runId: run.id, playbookId: cloned.playbook.id })
    expect(shown.snapshot.policyHash).toMatch(/^[a-f0-9]{64}$/)
    expect(runtime.getOrchestrationDb()).toBe(db)
  })

  it('keeps Run diagnostics readable when a future-schema snapshot cannot be verified', async () => {
    const cloned = (await call('agentOrchestration.playbookCloneTemplate', {
      templateId: 'builtin-safe-feature-delivery'
    })) as { playbook: { id: string; revision: number; policy: Record<string, unknown> } }
    const run = db.createRun({
      objective: 'Inspect skew',
      coordinatorHandle: 'term-future',
      coordinatorPaneKey: 'pane-future',
      explicitPlaybookId: cloned.playbook.id
    })
    const futurePolicy = { ...cloned.playbook.policy, futureAdditiveRule: true }
    const policyJson = JSON.stringify(futurePolicy)
    const policyHash = createHash('sha256').update(policyJson).digest('hex')
    db.db
      .prepare(
        `UPDATE orchestration_run_policy_snapshots
         SET policy_json = ?, policy_hash = ? WHERE run_id = ?`
      )
      .run(policyJson, policyHash, run.id)

    const policyShown = (await call('agentOrchestration.runPolicyShow', {
      runId: run.id
    })) as { snapshot: null; unreadable: { errorCode: string; playbookId: string } }
    const runShown = (await h.call('orchestration.runShow', { id: run.id }, ctx)) as {
      run: { id: string }
      policySnapshot: null
      policyUnreadable: { errorCode: string }
    }

    expect(policyShown).toMatchObject({
      snapshot: null,
      unreadable: { errorCode: 'policy_unreadable', playbookId: cloned.playbook.id }
    })
    expect(runShown).toMatchObject({
      run: { id: run.id },
      policySnapshot: null,
      policyUnreadable: { errorCode: 'policy_unreadable' }
    })
    expect(() => db.getRunOrchestrationPolicySnapshot(run.id)).toThrowError(
      expect.objectContaining({ code: 'policy_unreadable' })
    )
  })
})
