import type { AgentResourceSelectorResolution } from './agent-resource-index'
import type {
  DiagnoseOrchestrationPlaybookV2Params,
  OrchestrationDiagnostic,
  OrchestrationRemediation
} from './orchestration-playbook-diagnostics'
import type {
  OrchestrationPlaybookPolicyV2,
  StageResourceBinding
} from './orchestration-playbook-types'

export function collectResourceBindingDiagnostics(
  policy: OrchestrationPlaybookPolicyV2,
  params: Omit<DiagnoseOrchestrationPlaybookV2Params, 'policy'>
): OrchestrationDiagnostic[] {
  const diagnostics: OrchestrationDiagnostic[] = []
  const resolutionMap = buildResolutionMap(params.resourceResolutions ?? [], diagnostics)
  const registeredEnvironmentIds =
    params.registeredEnvironmentIds === undefined
      ? undefined
      : new Set(params.registeredEnvironmentIds)

  for (const [stageIndex, stage] of policy.workflow.stages.entries()) {
    for (const [bindingIndex, binding] of stage.resourceBindings.entries()) {
      const path = `workflow.stages.${stageIndex}.resourceBindings.${bindingIndex}`
      diagnoseSelectorScope(binding, stage.id, path, params, diagnostics)
      if (binding.approval === 'before-use') {
        diagnostics.push(
          bindingDiagnostic(
            'resource_approval_required',
            'warning',
            stage.id,
            binding,
            `${path}.approval`,
            'This resource requires approval before use.',
            [],
            'open-decision-gate'
          )
        )
      }
      if (
        binding.selector.executionHost.kind === 'fixed' &&
        registeredEnvironmentIds &&
        !registeredEnvironmentIds.has(binding.selector.executionHost.environmentId)
      ) {
        diagnostics.push(
          bindingDiagnostic(
            'selector_host_missing',
            'blocker',
            stage.id,
            binding,
            `${path}.selector.executionHost`,
            'The selected execution environment is not registered.',
            [`environmentId=${binding.selector.executionHost.environmentId}`],
            'select-source'
          )
        )
      }
      const resolution = resolutionMap.get(`${stage.id}\0${binding.id}`)
      if (resolution) {
        diagnostics.push(...resolutionDiagnostics(stage.id, binding, path, resolution))
      }
    }
  }
  return diagnostics
}

function diagnoseSelectorScope(
  binding: StageResourceBinding,
  stageId: string,
  path: string,
  params: Omit<DiagnoseOrchestrationPlaybookV2Params, 'policy'>,
  diagnostics: OrchestrationDiagnostic[]
): void {
  if (binding.selector.scope === 'fixed-project' && params.scope.kind === 'global') {
    diagnostics.push(
      bindingDiagnostic(
        'selector_scope_invalid',
        'blocker',
        stageId,
        binding,
        `${path}.selector.scope`,
        'A global playbook cannot bind a fixed project resource.',
        [`projectId=${binding.selector.projectId}`],
        'select-source'
      )
    )
  }
  if (
    params.phase === 'activation' &&
    binding.selector.scope === 'run-project' &&
    !params.runProjectId
  ) {
    diagnostics.push(
      bindingDiagnostic(
        'selector_run_project_missing',
        'blocker',
        stageId,
        binding,
        `${path}.selector.scope`,
        'This binding requires a Run project.',
        [],
        'select-source'
      )
    )
  }
}

function buildResolutionMap(
  resolutions: readonly AgentResourceSelectorResolution[],
  diagnostics: OrchestrationDiagnostic[]
): Map<string, AgentResourceSelectorResolution> {
  const resolutionMap = new Map<string, AgentResourceSelectorResolution>()
  for (const resolution of resolutions) {
    const key = `${resolution.stageId}\0${resolution.bindingId}`
    if (resolutionMap.has(key)) {
      diagnostics.push({
        code: 'selector_resolution_duplicate',
        severity: 'blocker',
        path: 'resourceResolutions',
        stageId: resolution.stageId,
        bindingId: resolution.bindingId,
        message: 'A resource binding has more than one preflight resolution.',
        evidence: [`stageId=${resolution.stageId}`, `bindingId=${resolution.bindingId}`],
        remediation: [{ kind: 'retry-preflight', label: 'Run resource preflight again.' }]
      })
      continue
    }
    resolutionMap.set(key, resolution)
  }
  return resolutionMap
}

function resolutionDiagnostics(
  stageId: string,
  binding: StageResourceBinding,
  path: string,
  resolution: AgentResourceSelectorResolution
): OrchestrationDiagnostic[] {
  const cardinalityStatus =
    resolution.status === 'resolved' && resolution.matches.length !== 1
      ? resolution.matches.length > 1
        ? 'ambiguous'
        : 'missing'
      : resolution.status
  const status =
    cardinalityStatus === 'resolved' && resolution.matches[0]!.availability !== 'available'
      ? resolution.matches[0]!.availability
      : cardinalityStatus
  if (status === 'resolved') {
    const match = resolution.matches[0]!
    if (match.kind === binding.kind) {
      return []
    }
    return [
      bindingDiagnostic(
        'selector_kind_mismatch',
        'blocker',
        stageId,
        binding,
        path,
        'The selected resource kind does not match the binding.',
        [`bindingKind=${binding.kind}`, `resourceKind=${match.kind}`],
        'select-source'
      )
    ]
  }
  if (status === 'ambiguous') {
    return [
      bindingDiagnostic(
        'selector_ambiguous',
        'blocker',
        stageId,
        binding,
        path,
        'The selector matches more than one resource on the execution host.',
        resolution.matches.map((match) => `resourceId=${match.id}`),
        'select-source'
      )
    ]
  }
  if (!binding.required) {
    return []
  }
  if (status === 'unverifiable') {
    return [
      bindingDiagnostic(
        'required_resource_unverifiable',
        'warning',
        stageId,
        binding,
        path,
        'The execution host cannot currently verify this required resource.',
        resolution.matches.map((match) => `resourceId=${match.id}`),
        'open-decision-gate'
      )
    ]
  }
  return [
    bindingDiagnostic(
      status === 'invalid' ? 'required_resource_invalid' : 'required_resource_missing',
      'blocker',
      stageId,
      binding,
      path,
      status === 'invalid'
        ? 'The required resource is invalid.'
        : 'The required resource is missing.',
      resolution.matches.map((match) => `resourceId=${match.id}`),
      'select-source'
    )
  ]
}

function bindingDiagnostic(
  code: string,
  severity: OrchestrationDiagnostic['severity'],
  stageId: string,
  binding: StageResourceBinding,
  path: string,
  message: string,
  evidence: string[],
  remediationKind: OrchestrationRemediation['kind']
): OrchestrationDiagnostic {
  return {
    code,
    severity,
    path,
    stageId,
    bindingId: binding.id,
    message,
    evidence,
    remediation: [{ kind: remediationKind, label: 'Review this resource binding.', path }]
  }
}
