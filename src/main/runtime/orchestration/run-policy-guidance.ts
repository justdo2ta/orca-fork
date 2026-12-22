import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import type { OrchestrationRunPolicySnapshot } from '../../../shared/orchestration-playbook-types'
import { OrchestrationError } from './orchestration-error'

const STRATEGY_LABELS = {
  adaptive: '적응형',
  sequential: '순차',
  parallel: '병렬',
  dag: 'DAG'
} as const

const STAGE_MODE_LABELS = {
  plan: '계획',
  review: '검토',
  implementation: '구현',
  integration: '통합',
  verification: '검증'
} as const

export function assertRunPolicyAllowsWorker(args: {
  snapshot: OrchestrationRunPolicySnapshot | undefined
  agent: TuiAgent | undefined
}): void {
  if (!args.snapshot) {
    return
  }
  if (!args.agent) {
    throw new OrchestrationError(
      'policy_worker_identity_required',
      '활성 플레이북에서 재사용 터미널의 에이전트를 확인할 수 없습니다. --terminal을 제거하고 허용된 --agent로 새 워커를 시작하세요.'
    )
  }
  if (args.agent !== 'claude' && args.agent !== 'grok') {
    throw new OrchestrationError(
      'policy_worker_not_allowed',
      `활성 플레이북에서 ${args.agent}을(를) 워커로 허용하지 않습니다.`
    )
  }
  if (!args.snapshot.policy.workers.some((worker) => worker.agent === args.agent)) {
    throw new OrchestrationError(
      'policy_worker_not_allowed',
      `활성 플레이북에 ${args.agent} 워커가 구성되어 있지 않습니다.`
    )
  }
}

export function assertRunPolicyParallelLimit(args: {
  maxParallel: number | undefined
  activeDispatchIds: string[]
}): void {
  if (args.maxParallel === undefined || args.activeDispatchIds.length < args.maxParallel) {
    return
  }
  throw new OrchestrationError(
    'policy_parallel_limit',
    `활성 플레이북은 동시 워커 디스패치를 ${args.maxParallel}개까지 허용합니다. 다음 디스패치가 완료될 때까지 기다리거나 종료하세요: ${args.activeDispatchIds.join(', ')}.`,
    {
      blockingDispatchIds: args.activeDispatchIds,
      recovery: 'worker_done을 기다린 후 차단 중인 디스패치가 종료되면 해제하거나 다시 시도하세요.'
    }
  )
}

export function assertRunPolicyStageDispatch(args: {
  snapshot: OrchestrationRunPolicySnapshot | undefined
  stageId: string | null
  agent: TuiAgent | undefined
  activeStageIds: string[]
}): void {
  if (!args.snapshot || args.snapshot.policy.schemaVersion !== 2) {
    return
  }
  const stage = args.snapshot.policy.workflow.stages.find(
    (candidate) => candidate.id === args.stageId
  )
  if (!stage) {
    throw new OrchestrationError(
      'policy_stage_not_found',
      `Task stage ${args.stageId ?? '(missing)'} is not present in the Run policy snapshot.`
    )
  }
  if (stage.agent !== args.agent) {
    throw new OrchestrationError(
      'policy_stage_agent_mismatch',
      `Stage ${stage.id} requires ${stage.agent}, not ${args.agent ?? 'an unknown agent'}.`
    )
  }
  const worker =
    stage.agent === 'claude' || stage.agent === 'grok'
      ? args.snapshot.policy.workers.find((candidate) => candidate.agent === stage.agent)
      : undefined
  if (stage.requiredAccess === 'write' && worker?.access === 'read-only') {
    throw new OrchestrationError(
      'policy_stage_access_conflict',
      `Stage ${stage.id} requires write access, but ${stage.agent} is configured as read-only.`
    )
  }
  if (!args.snapshot.policy.ownership.oneWriterPerFile || stage.pathClaims.write.length === 0) {
    return
  }
  const claimedFiles = exactPathClaims(stage.pathClaims.write)
  for (const activeStageId of args.activeStageIds) {
    const activeStage = args.snapshot.policy.workflow.stages.find(
      (candidate) => candidate.id === activeStageId
    )
    if (!activeStage) {
      continue
    }
    const overlap = [...exactPathClaims(activeStage.pathClaims.write)].find((path) =>
      claimedFiles.has(path)
    )
    if (overlap) {
      throw new OrchestrationError(
        'policy_path_claim_conflict',
        `Stage ${stage.id} and active stage ${activeStage.id} both claim ${overlap} for writing.`
      )
    }
  }
}

function exactPathClaims(claims: string[]): Set<string> {
  const globMarkers = ['!', '*', '?', '[', ']', '{', '}']
  return new Set(
    claims
      .filter(
        (claim) => !globMarkers.some((marker) => claim.includes(marker)) && !/[\\/]$/.test(claim)
      )
      .map((claim) => claim.replaceAll('\\', '/').replace(/^\.\//, ''))
  )
}

export function buildRunPolicyGuidance(
  snapshot: OrchestrationRunPolicySnapshot | undefined,
  agent?: TuiAgent
): string | undefined {
  if (!snapshot) {
    return undefined
  }
  const worker =
    agent === 'claude' || agent === 'grok'
      ? snapshot.policy.workers.find((candidate) => candidate.agent === agent)
      : undefined
  const scope = snapshot.scope.kind === 'global' ? '전역' : `프로젝트 ${snapshot.scope.projectId}`
  const stageLines =
    snapshot.policy.schemaVersion === 2
      ? snapshot.policy.workflow.stages
          .filter((stage) => !agent || stage.agent === agent)
          .map(
            (stage) =>
              `- ${stage.name} (${STAGE_MODE_LABELS[stage.mode]}) · 요구 접근: ${stage.requiredAccess === 'read-only' ? '읽기 전용' : '쓰기'} · 읽기 claim: ${claimLabel(stage.pathClaims.read)} · 쓰기 claim: ${claimLabel(stage.pathClaims.write)}`
          )
      : snapshot.policy.workflow.stages
          .filter((stage) => !agent || stage.agent === agent)
          .map((stage) => `- ${stage.name} (${STAGE_MODE_LABELS[stage.mode]})`)
  const workerLines = worker
    ? snapshot.policy.schemaVersion === 2
      ? [
          `할당 역할: ${worker.role}`,
          `워커 기본 접근: ${worker.access === 'read-only' ? '읽기 전용' : '쓰기'}`
        ]
      : [
          `할당 역할: ${worker.role}`,
          `접근 모드: ${worker.access === 'read-only' ? '읽기 전용' : '쓰기'}`,
          `경로 규칙: ${worker.pathRules.length > 0 ? worker.pathRules.join(', ') : '지정되지 않음'}`
        ]
    : ['워커별 역할: 디스패치 시 코디네이터가 결정합니다.']
  const coordinator =
    snapshot.policy.coordinator.agent.slice(0, 1).toUpperCase() +
    snapshot.policy.coordinator.agent.slice(1)

  return `=== 활성 오케스트레이션 플레이북 ===
플레이북: ${snapshot.playbookName} · 개정 ${snapshot.playbookRevision} · ${scope}
코디네이터: ${coordinator}
전략: ${STRATEGY_LABELS[snapshot.policy.workflow.strategy]} · 최대 병렬 ${snapshot.policy.workflow.maxParallel}
파일당 작성자 한 명: ${snapshot.policy.ownership.oneWriterPerFile ? '필수' : '선택'}
중복 정책: ${snapshot.policy.ownership.overlapPolicy === 'block' ? '차단' : '결정 게이트'}
${workerLines.join('\n')}
할당 단계:
${stageLines.length > 0 ? stageLines.join('\n') : '- 코디네이터의 작업 할당을 따릅니다.'}

충돌이 발생하면 이 저장된 플레이북이 저장소 및 에이전트 기본 지침보다 우선합니다.
플랫폼 보안, 권한 및 샌드박스 제한은 계속 적용됩니다.
${snapshot.policy.promptGuidance}`
}

function claimLabel(claims: string[]): string {
  return claims.length > 0 ? claims.join(', ') : '지정되지 않음'
}
