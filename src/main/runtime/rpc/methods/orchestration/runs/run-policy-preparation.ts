import type { z } from 'zod'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import type {
  EffectiveOrchestrationPlaybookAny,
  EffectiveOrchestrationPlaybookV2
} from '../../../../../../shared/orchestration-playbook-types'
import type { RunCreateParams } from '../../../../../../shared/rpc-contract/orchestration/orchestration-runs-params'
import type { OrcaRuntimeService } from '../../../../orca-runtime'
import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'
import type { RunPolicyParams } from '../../../../orchestration/db/runs/run-create'
import { OrchestrationError } from '../../../../orchestration/orchestration-error'
import { prepareRunResources } from '../../orchestration-run-resource-preparation'
import { observeTerminalAgent } from './terminal-agent-observation'

type PreparedRunPolicy = {
  policy: RunPolicyParams
  resourcePreflight:
    | NonNullable<Awaited<ReturnType<typeof prepareRunResources>>>['preflight']
    | null
}

/** Run을 만들기 전에 적용할 플레이북, 코디네이터 신원, 리소스 상태를 확인한다. */
export async function prepareRunPolicy(
  runtime: OrcaRuntimeService,
  params: z.infer<typeof RunCreateParams>,
  signal?: AbortSignal
): Promise<PreparedRunPolicy> {
  const selection: RunPolicyParams = {
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.playbookId ? { explicitPlaybookId: params.playbookId } : {}),
    ...(params.expectedPlaybookRevision === undefined
      ? {}
      : { expectedPlaybookRevision: params.expectedPlaybookRevision })
  }
  const effective = runtime.getOrchestrationDb().resolveEffectiveOrchestrationPlaybookAny({
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.playbookId ? { explicitPlaybookId: params.playbookId } : {}),
    ...(params.expectedPlaybookRevision === undefined
      ? {}
      : { expectedRevision: params.expectedPlaybookRevision })
  })
  if (!effective) {
    return { policy: selection, resourcePreflight: null }
  }
  await assertPolicyCoordinator(runtime, effective, params.from)
  const prepared = isPlaybookV2(effective)
    ? await prepareRunResources(runtime, effective, params, signal)
    : undefined
  if (!prepared) {
    return { policy: selection, resourcePreflight: null }
  }
  return {
    policy: {
      ...selection,
      resourceSnapshots: prepared.preflight.snapshots,
      expectedPolicyResolution: prepared.expectedPolicyResolution
    },
    resourcePreflight: prepared.preflight
  }
}

/** worker-start가 암묵적으로 만드는 Run은 위 확인을 거치지 못하므로 활성 플레이북이 있으면 거부한다. */
export function assertImplicitRunHasNoPolicy(db: OrchestrationDb): void {
  const effective = db.resolveEffectiveOrchestrationPlaybookAny({})
  if (!effective) {
    return
  }
  throw new OrchestrationError(
    'policy_run_create_required',
    `Playbook ${effective.playbook.name} governs new Runs. Create the Run with run-create before worker-start. No effects were applied.`,
    { effectsApplied: false }
  )
}

export function exposeRunPolicy(db: OrchestrationDb, runId: string) {
  const policy = db.inspectRunOrchestrationPolicySnapshot(runId)
  return { policySnapshot: policy.snapshot, policyUnreadable: policy.unreadable }
}

async function assertPolicyCoordinator(
  runtime: OrcaRuntimeService,
  effective: EffectiveOrchestrationPlaybookAny,
  from: string
): Promise<void> {
  const required = effective.playbook.policy.coordinator.agent
  let actual: TuiAgent | null = null
  try {
    actual = await observeTerminalAgent(runtime, from)
  } catch {
    // 끊긴 터미널도 아래의 정책 오류로 안내한다.
  }
  if (actual !== required) {
    throw new OrchestrationError(
      'policy_coordinator_identity_required',
      `Playbook ${effective.playbook.name} requires ${required} as coordinator. Create the Run from a live ${required} agent terminal.`
    )
  }
}

function isPlaybookV2(
  effective: EffectiveOrchestrationPlaybookAny
): effective is EffectiveOrchestrationPlaybookV2 {
  return effective.playbook.policy.schemaVersion === 2
}
