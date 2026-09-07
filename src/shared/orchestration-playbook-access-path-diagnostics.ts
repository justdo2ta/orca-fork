import type { OrchestrationDiagnostic } from './orchestration-playbook-diagnostics'
import type { OrchestrationPlaybookPolicyV2 } from './orchestration-playbook-types'

export function collectAccessPathDiagnostics(
  policy: OrchestrationPlaybookPolicyV2,
  phase: 'authoring' | 'activation'
): OrchestrationDiagnostic[] {
  return [...accessDiagnostics(policy, phase), ...pathClaimDiagnostics(policy, phase)]
}

function accessDiagnostics(
  policy: OrchestrationPlaybookPolicyV2,
  phase: 'authoring' | 'activation'
): OrchestrationDiagnostic[] {
  const workerAccess = new Map(policy.workers.map((worker) => [worker.agent, worker.access]))
  return policy.workflow.stages.flatMap((stage, stageIndex) => {
    const configuredAccess =
      stage.agent === 'codex'
        ? policy.coordinator.canWrite
          ? 'write'
          : 'read-only'
        : workerAccess.get(stage.agent)
    if (stage.requiredAccess !== 'write' || configuredAccess !== 'read-only') {
      return []
    }
    return [
      {
        code: 'stage_access_conflict',
        severity: phase === 'activation' ? ('blocker' as const) : ('warning' as const),
        path: `workflow.stages.${stageIndex}.requiredAccess`,
        stageId: stage.id,
        message: `Stage ${stage.id} requires write access but ${stage.agent} is read-only.`,
        evidence: [`requiredAccess=write`, `agent=${stage.agent}`, `configuredAccess=read-only`],
        remediation: [
          {
            kind: 'change-access' as const,
            label: 'Allow writes or make the stage read-only.',
            path: `workflow.stages.${stageIndex}.requiredAccess`
          },
          {
            kind: 'change-agent' as const,
            label: 'Assign a write-capable agent.',
            path: `workflow.stages.${stageIndex}.agent`
          }
        ]
      }
    ]
  })
}

function pathClaimDiagnostics(
  policy: OrchestrationPlaybookPolicyV2,
  phase: 'authoring' | 'activation'
): OrchestrationDiagnostic[] {
  if (policy.workflow.strategy === 'sequential') {
    return []
  }
  const diagnostics: OrchestrationDiagnostic[] = []
  const stages = policy.workflow.stages
  for (let leftIndex = 0; leftIndex < stages.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < stages.length; rightIndex += 1) {
      const left = stages[leftIndex]!
      const right = stages[rightIndex]!
      if (isDependencyOrdered(policy, left.id, right.id)) {
        continue
      }
      for (const leftClaim of left.pathClaims.write) {
        for (const rightClaim of right.pathClaims.write) {
          const overlap = classifyClaimOverlap(leftClaim, rightClaim)
          if (!overlap) {
            continue
          }
          diagnostics.push({
            code: overlap === 'exact' ? 'path_claim_conflict' : 'path_claim_overlap_uncertain',
            severity: 'warning',
            path: `workflow.stages.${rightIndex}.pathClaims.write`,
            stageId: right.id,
            message:
              overlap === 'exact'
                ? `Stages ${left.id} and ${right.id} claim the same write path.`
                : `Write claims for stages ${left.id} and ${right.id} may overlap.`,
            evidence: [`${left.id}:${leftClaim}`, `${right.id}:${rightClaim}`],
            remediation: [
              {
                kind:
                  overlap === 'uncertain' && phase === 'activation'
                    ? 'open-decision-gate'
                    : 'change-path-claim',
                label:
                  overlap === 'uncertain' && phase === 'activation'
                    ? 'Review the possible overlap before execution.'
                    : 'Make the stage write claims disjoint.',
                path: `workflow.stages.${rightIndex}.pathClaims.write`
              }
            ]
          })
        }
      }
    }
  }
  return diagnostics
}

function isDependencyOrdered(
  policy: OrchestrationPlaybookPolicyV2,
  leftStageId: string,
  rightStageId: string
): boolean {
  const dependencies = new Map(
    policy.workflow.stages.map((stage) => [stage.id, stage.dependsOn] as const)
  )
  const reaches = (stageId: string, targetId: string, visited = new Set<string>()): boolean => {
    if (visited.has(stageId)) {
      return false
    }
    visited.add(stageId)
    return (dependencies.get(stageId) ?? []).some(
      (dependency) => dependency === targetId || reaches(dependency, targetId, visited)
    )
  }
  return reaches(leftStageId, rightStageId) || reaches(rightStageId, leftStageId)
}

function classifyClaimOverlap(left: string, right: string): 'exact' | 'uncertain' | null {
  const normalizedLeft = normalizeClaim(left)
  const normalizedRight = normalizeClaim(right)
  if (normalizedLeft === normalizedRight) {
    return 'exact'
  }
  const leftPrefix = staticClaimPrefix(normalizedLeft)
  const rightPrefix = staticClaimPrefix(normalizedRight)
  if (!leftPrefix || !rightPrefix) {
    return 'uncertain'
  }
  if (
    leftPrefix.startsWith(`${rightPrefix}/`) ||
    rightPrefix.startsWith(`${leftPrefix}/`) ||
    (hasGlob(normalizedLeft) && hasGlob(normalizedRight) && leftPrefix === rightPrefix)
  ) {
    return 'uncertain'
  }
  return null
}

function normalizeClaim(claim: string): string {
  return claim.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
}

function staticClaimPrefix(claim: string): string {
  const magicIndex = claim.search(/[*?[{]/)
  return (magicIndex === -1 ? claim : claim.slice(0, magicIndex)).replace(/\/+$/, '')
}

function hasGlob(claim: string): boolean {
  return /[*?[{]/.test(claim)
}
