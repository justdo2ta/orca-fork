import { z } from 'zod'
import { defineMethod, type RpcMethod } from '../core'
import { OptionalBoolean, OptionalString, requiredString } from '../schemas'
import { ORCHESTRATION_RUN_PAGE_LIMIT } from '../../../../shared/orchestration-run-pagination'
import type {
  EffectiveOrchestrationPlaybookAny,
  EffectiveOrchestrationPlaybookV2
} from '../../../../shared/orchestration-playbook-types'
import type { TuiAgent } from '../../../../shared/tui-agent'
import type {
  OrcaRuntimeService,
  OrchestrationCompatibilityCallerAuthority
} from '../../orca-runtime'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import { prepareRunResources } from './orchestration-run-resource-preparation'
import { assertCallerHandleMatchesEvidence } from './orchestration-run-scope'

const RunCreateParams = z
  .object({
    objective: requiredString('Missing --objective'),
    from: requiredString('Missing coordinator terminal'),
    projectId: OptionalString,
    playbookId: OptionalString,
    expectedPlaybookRevision: z.number().int().min(1).optional()
  })
  .refine((params) => params.expectedPlaybookRevision === undefined || Boolean(params.playbookId), {
    path: ['expectedPlaybookRevision'],
    message: '--playbook-revision requires --playbook.'
  })

const RunUseParams = z.object({
  id: requiredString('Missing --id'),
  from: requiredString('Missing coordinator terminal'),
  takeoverLegacy: OptionalBoolean
})

const RunCurrentParams = z.object({ from: requiredString('Missing coordinator terminal') })
const RunListParams = z.object({
  limit: z.number().int().min(1).max(ORCHESTRATION_RUN_PAGE_LIMIT).optional(),
  cursor: z.string().min(1).optional()
})
const RunShowParams = z.object({ id: requiredString('Missing --id'), from: OptionalString })

function requireCallerPane(
  runtime: OrcaRuntimeService,
  handle: string,
  callerAuthority?: OrchestrationCompatibilityCallerAuthority
): string {
  const paneKey =
    callerAuthority?.terminalHandle === handle
      ? callerAuthority.paneKey
      : runtime.getTerminalPaneKey(handle)
  if (!paneKey) {
    throw new OrchestrationError(
      'stable_pane_required',
      'The coordinator terminal has no stable pane identity. Run this command inside a live Orca terminal.'
    )
  }
  return paneKey
}

function isEffectivePlaybookV2(
  effective: EffectiveOrchestrationPlaybookAny | undefined
): effective is EffectiveOrchestrationPlaybookV2 {
  return effective?.playbook.policy.schemaVersion === 2
}

export const ORCHESTRATION_RUN_METHODS: RpcMethod[] = [
  defineMethod({
    name: 'orchestration.runCreate',
    params: RunCreateParams,
    handler: async (params, { orchestrationCompatibilityEvidence, runtime, signal }) => {
      assertCallerHandleMatchesEvidence(runtime, params.from, orchestrationCompatibilityEvidence)
      const paneKey = requireCallerPane(runtime, params.from)
      const db = runtime.getOrchestrationDb()
      const effective = db.resolveEffectiveOrchestrationPlaybookAny({
        ...(params.projectId ? { projectId: params.projectId } : {}),
        ...(params.playbookId ? { explicitPlaybookId: params.playbookId } : {}),
        ...(params.expectedPlaybookRevision === undefined
          ? {}
          : { expectedRevision: params.expectedPlaybookRevision })
      })
      if (effective) {
        let actualCoordinator: TuiAgent | null = null
        try {
          if (await runtime.isTerminalRunningAgent(params.from)) {
            actualCoordinator = await runtime.getTerminalOrchestrationAgent(params.from)
          }
        } catch {
          // The typed policy error below is the stable recovery surface for stale or bare terminals.
        }
        if (actualCoordinator !== effective.playbook.policy.coordinator.agent) {
          throw new OrchestrationError(
            'policy_coordinator_identity_required',
            `Playbook ${effective.playbook.name} requires ${effective.playbook.policy.coordinator.agent} as coordinator. Create the Run from a live Codex agent terminal.`
          )
        }
      }
      const resourcePreparation = isEffectivePlaybookV2(effective)
        ? await prepareRunResources(runtime, effective, params, signal)
        : undefined
      const priorRun = db.getCurrentRunForPane(paneKey)
      const run = db.createRun({
        objective: params.objective,
        coordinatorHandle: params.from,
        coordinatorPaneKey: paneKey,
        ...(params.projectId ? { projectId: params.projectId } : {}),
        ...(params.playbookId ? { explicitPlaybookId: params.playbookId } : {}),
        ...(params.expectedPlaybookRevision === undefined
          ? {}
          : { expectedPlaybookRevision: params.expectedPlaybookRevision }),
        ...(resourcePreparation
          ? {
              resourceSnapshots: resourcePreparation.preflight.snapshots,
              expectedPolicyResolution: resourcePreparation.expectedPolicyResolution
            }
          : {})
      })
      runtime.cancelMessageWaiters(params.from)
      if (priorRun) {
        runtime.cancelMessageWaiters(`run:${priorRun.id}`)
      }
      return {
        run,
        binding: { consumerGeneration: run.consumer_generation },
        policySnapshot: db.getRunOrchestrationPolicySnapshot(run.id) ?? null,
        resourcePreflight: resourcePreparation?.preflight ?? null
      }
    }
  }),
  defineMethod({
    name: 'orchestration.runUse',
    params: RunUseParams,
    handler: (
      params,
      {
        runtime,
        legacyCoordinatorAuthority,
        orchestrationCompatibilityEvidence,
        orchestrationCompatibilityCallerAuthority: callerAuthority
      }
    ) => {
      const paneKey = requireCallerPane(runtime, params.from, callerAuthority)
      if (
        params.takeoverLegacy &&
        (callerAuthority?.terminalHandle !== params.from || callerAuthority.paneKey !== paneKey)
      ) {
        throw new OrchestrationError(
          'legacy_read_only',
          'Legacy takeover must be invoked by the live coordinator agent terminal it will bind. No effects were applied.',
          { effectsApplied: false }
        )
      }
      assertCallerHandleMatchesEvidence(runtime, params.from, orchestrationCompatibilityEvidence)
      const db = runtime.getOrchestrationDb()
      const priorRun = db.getCurrentRunForPane(paneKey)
      const run = db.bindRun({
        runId: params.id,
        coordinatorHandle: params.from,
        coordinatorPaneKey: paneKey,
        takeoverLegacy: params.takeoverLegacy,
        legacyCoordinatorAuthority
      })
      if (!run) {
        throw new OrchestrationError(
          'run_not_found',
          `Run ${params.id} was not found or is inspect-only.`
        )
      }
      runtime.cancelMessageWaiters(params.from)
      runtime.cancelMessageWaiters(`run:${params.id}`)
      if (priorRun && priorRun.id !== params.id) {
        runtime.cancelMessageWaiters(`run:${priorRun.id}`)
      }
      return { run, binding: { consumerGeneration: run.consumer_generation } }
    }
  }),
  defineMethod({
    name: 'orchestration.runCurrent',
    params: RunCurrentParams,
    handler: (params, { orchestrationCompatibilityEvidence, runtime }) => {
      assertCallerHandleMatchesEvidence(runtime, params.from, orchestrationCompatibilityEvidence)
      const paneKey = requireCallerPane(runtime, params.from)
      const db = runtime.getOrchestrationDb()
      const run = db.getCurrentRunForPane(paneKey) ?? null
      const policy = run
        ? db.inspectRunOrchestrationPolicySnapshot(run.id)
        : { snapshot: null, unreadable: null }
      return {
        run,
        policySnapshot: policy.snapshot,
        policyUnreadable: policy.unreadable
      }
    }
  }),
  defineMethod({
    name: 'orchestration.runList',
    params: RunListParams,
    handler: (params, { runtime }) => runtime.getOrchestrationDb().listRuns(params)
  }),
  defineMethod({
    name: 'orchestration.runShow',
    params: RunShowParams,
    handler: (params, { runtime }) => {
      const run = runtime.getOrchestrationDb().getRun(params.id)
      if (!run) {
        throw new OrchestrationError('run_not_found', `Run ${params.id} was not found.`)
      }
      const policy = runtime.getOrchestrationDb().inspectRunOrchestrationPolicySnapshot(run.id)
      return { run, policySnapshot: policy.snapshot, policyUnreadable: policy.unreadable }
    }
  })
]
