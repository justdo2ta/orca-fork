import type { OrchestrationDiagnostic } from './orchestration-playbook-diagnostics'
import type { OrchestrationPlaybookPolicyV2 } from './orchestration-playbook-types'
import type {
  OrchestrationRunResourceObservation,
  OrchestrationRunResourceSnapshot
} from './orchestration-run-resource-snapshot'

export function diagnoseRunResourceChanges(params: {
  policy: OrchestrationPlaybookPolicyV2
  snapshots: readonly OrchestrationRunResourceSnapshot[]
  observations: readonly OrchestrationRunResourceObservation[]
}): OrchestrationDiagnostic[] {
  const diagnostics: OrchestrationDiagnostic[] = []
  const bindings = new Map<
    string,
    OrchestrationPlaybookPolicyV2['workflow']['stages'][number]['resourceBindings'][number]
  >(
    params.policy.workflow.stages.flatMap((stage) =>
      stage.resourceBindings.map((binding) => [`${stage.id}\0${binding.id}`, binding] as const)
    )
  )
  const observations = observationMap(params.observations, diagnostics)

  for (const snapshot of params.snapshots) {
    const key = `${snapshot.stageId}\0${snapshot.bindingId}`
    const binding = bindings.get(key)
    const path = bindingPath(params.policy, snapshot.stageId, snapshot.bindingId)
    if (!binding) {
      diagnostics.push(
        resourceDiagnostic(
          'resource_snapshot_binding_missing',
          'blocker',
          snapshot,
          path,
          'The Run resource snapshot no longer maps to its policy binding.',
          [],
          'select-source'
        )
      )
      continue
    }
    const observation = observations.get(key)
    if (!observation) {
      diagnostics.push(
        resourceDiagnostic(
          'resource_recheck_unverifiable',
          'warning',
          snapshot,
          path,
          'The execution host did not return a resource observation.',
          [],
          'open-decision-gate'
        )
      )
      continue
    }
    if (
      observation.resourceId !== snapshot.resourceId ||
      observation.executionHostId !== snapshot.executionHostId
    ) {
      diagnostics.push(
        resourceDiagnostic(
          'resource_identity_changed',
          'blocker',
          snapshot,
          path,
          'Resource preflight resolved a different host-owned identity.',
          [
            `snapshot=${snapshot.executionHostId}:${snapshot.resourceId}`,
            `observed=${observation.executionHostId}:${observation.resourceId}`
          ],
          'select-source'
        )
      )
      continue
    }
    diagnostics.push(...availabilityDiagnostics(snapshot, observation, binding.required, path))
    if (observation.availability === 'available') {
      diagnostics.push(...hashDiagnostics(snapshot, observation, path))
    }
  }
  return diagnostics
}

function observationMap(
  observations: readonly OrchestrationRunResourceObservation[],
  diagnostics: OrchestrationDiagnostic[]
): Map<string, OrchestrationRunResourceObservation> {
  const map = new Map<string, OrchestrationRunResourceObservation>()
  for (const observation of observations) {
    const key = `${observation.stageId}\0${observation.bindingId}`
    if (map.has(key)) {
      diagnostics.push({
        code: 'resource_observation_duplicate',
        severity: 'blocker',
        path: 'resourceObservations',
        stageId: observation.stageId,
        bindingId: observation.bindingId,
        message: 'The execution host returned duplicate resource observations.',
        evidence: [],
        remediation: [{ kind: 'retry-preflight', label: 'Run resource preflight again.' }]
      })
      continue
    }
    map.set(key, observation)
  }
  return map
}

function availabilityDiagnostics(
  snapshot: OrchestrationRunResourceSnapshot,
  observation: OrchestrationRunResourceObservation,
  required: boolean,
  path: string
): OrchestrationDiagnostic[] {
  if (observation.availability === 'available') {
    return []
  }
  if (observation.availability === 'unverifiable') {
    return [
      resourceDiagnostic(
        'resource_recheck_unverifiable',
        'warning',
        snapshot,
        path,
        'The execution host cannot currently verify this resource.',
        [`checkedAt=${observation.checkedAt}`],
        'open-decision-gate'
      )
    ]
  }
  return [
    resourceDiagnostic(
      observation.availability === 'invalid'
        ? 'resource_became_invalid'
        : 'resource_became_missing',
      required ? 'blocker' : 'warning',
      snapshot,
      path,
      observation.availability === 'invalid'
        ? 'The snapshotted resource is now invalid.'
        : 'The snapshotted resource is now missing.',
      [`checkedAt=${observation.checkedAt}`],
      required ? 'select-source' : 'open-decision-gate'
    )
  ]
}

function hashDiagnostics(
  snapshot: OrchestrationRunResourceSnapshot,
  observation: OrchestrationRunResourceObservation,
  path: string
): OrchestrationDiagnostic[] {
  if (!snapshot.contentHash || snapshot.contentHash === observation.contentHash) {
    return []
  }
  if (!observation.contentHash) {
    return [
      resourceDiagnostic(
        'resource_hash_unverifiable',
        'warning',
        snapshot,
        path,
        'The execution host could not verify the snapshotted content hash.',
        [`snapshotHash=${snapshot.contentHash}`],
        'open-decision-gate'
      )
    ]
  }
  return [
    resourceDiagnostic(
      'resource_hash_changed',
      'blocker',
      snapshot,
      path,
      'The resource content changed after the Run snapshot was created.',
      [`snapshotHash=${snapshot.contentHash}`, `observedHash=${observation.contentHash}`],
      'open-decision-gate'
    )
  ]
}

function bindingPath(
  policy: OrchestrationPlaybookPolicyV2,
  stageId: string,
  bindingId: string
): string {
  const stageIndex = policy.workflow.stages.findIndex((stage) => stage.id === stageId)
  const bindingIndex =
    stageIndex === -1
      ? -1
      : policy.workflow.stages[stageIndex]!.resourceBindings.findIndex(
          (binding) => binding.id === bindingId
        )
  return bindingIndex === -1
    ? 'workflow.stages'
    : `workflow.stages.${stageIndex}.resourceBindings.${bindingIndex}`
}

function resourceDiagnostic(
  code: string,
  severity: OrchestrationDiagnostic['severity'],
  snapshot: OrchestrationRunResourceSnapshot,
  path: string,
  message: string,
  evidence: string[],
  remediationKind: OrchestrationDiagnostic['remediation'][number]['kind']
): OrchestrationDiagnostic {
  return {
    code,
    severity,
    path,
    stageId: snapshot.stageId,
    bindingId: snapshot.bindingId,
    message,
    evidence,
    remediation: [{ kind: remediationKind, label: 'Review the Run resource snapshot.', path }]
  }
}
