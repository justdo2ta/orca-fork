import {
  OrchestrationPlaybookPolicyAnySchema,
  OrchestrationPlaybookPolicySchema,
  OrchestrationPlaybookPolicyV2Schema,
  type OrchestrationPlaybookPolicyAny,
  type OrchestrationPlaybookPolicyV2,
  type OrchestrationPlaybookValidationIssue
} from './orchestration-playbook-types'
import { maskMcpSecretText } from './mcp/configuration/mcp-server-inspection'

const ALLOWED_TEMPLATE_VARIABLES = new Set([
  'run.objective',
  'run.projectId',
  'stage.id',
  'stage.name'
])
const SECRET_INPUT_NAME_PATTERN =
  /(?:api[_-]?key|auth|credential|password|private[_-]?key|secret|token)/i

export function validateOrchestrationPlaybookPolicy(
  value: unknown
): OrchestrationPlaybookValidationIssue[] {
  const parsed = OrchestrationPlaybookPolicySchema.safeParse(value)
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }))
  }
  return validatePolicyRelationships(parsed.data)
}

export function validateOrchestrationPlaybookPolicyV2(
  value: unknown
): OrchestrationPlaybookValidationIssue[] {
  const parsed = OrchestrationPlaybookPolicyV2Schema.safeParse(value)
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }))
  }
  return validatePolicyRelationships(parsed.data)
}

export function validateOrchestrationPlaybookPolicyAny(
  value: unknown
): OrchestrationPlaybookValidationIssue[] {
  const parsed = OrchestrationPlaybookPolicyAnySchema.safeParse(value)
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }))
  }
  return validatePolicyRelationships(parsed.data)
}

function validatePolicyRelationships(
  policy: OrchestrationPlaybookPolicyAny
): OrchestrationPlaybookValidationIssue[] {
  const issues: OrchestrationPlaybookValidationIssue[] = []
  const workerAgents = new Set<string>()
  for (const [index, worker] of policy.workers.entries()) {
    if (workerAgents.has(worker.agent)) {
      issues.push({
        path: `workers.${index}.agent`,
        message: '워커 에이전트는 중복될 수 없습니다.'
      })
    }
    workerAgents.add(worker.agent)
  }

  const stageIds = new Set<string>()
  for (const [index, stage] of policy.workflow.stages.entries()) {
    if (stageIds.has(stage.id)) {
      issues.push({ path: `workflow.stages.${index}.id`, message: '단계 ID는 중복될 수 없습니다.' })
    }
    stageIds.add(stage.id)
    if (stage.agent !== 'codex' && !workerAgents.has(stage.agent)) {
      issues.push({
        path: `workflow.stages.${index}.agent`,
        message: `${stage.agent} 에이전트가 워커로 구성되지 않았습니다.`
      })
    }
  }
  if (policy.schemaVersion === 2) {
    for (const [index, stage] of policy.workflow.stages.entries()) {
      validateStageV2(stage, index, issues)
    }
  }

  for (const [index, stage] of policy.workflow.stages.entries()) {
    for (const dependency of stage.dependsOn) {
      if (dependency === stage.id) {
        issues.push({
          path: `workflow.stages.${index}.dependsOn`,
          message: '단계는 자기 자신에 의존할 수 없습니다.'
        })
      } else if (!stageIds.has(dependency)) {
        issues.push({
          path: `workflow.stages.${index}.dependsOn`,
          message: `알 수 없는 단계 의존성입니다: ${dependency}.`
        })
      }
    }
  }

  if (hasDependencyCycle(policy)) {
    issues.push({
      path: 'workflow.stages',
      message: '워크플로 단계 의존성에 순환 참조가 있습니다.'
    })
  }

  const fallbackAgents = new Set(policy.fallback.order)
  if (fallbackAgents.size !== policy.fallback.order.length) {
    issues.push({ path: 'fallback.order', message: '대체 실행 에이전트는 중복될 수 없습니다.' })
  }
  for (const agent of fallbackAgents) {
    if (!workerAgents.has(agent)) {
      issues.push({
        path: 'fallback.order',
        message: `대체 실행 에이전트 ${agent}이(가) 워커로 구성되지 않았습니다.`
      })
    }
  }
  return issues
}

function hasDependencyCycle(policy: OrchestrationPlaybookPolicyAny): boolean {
  const dependencies = new Map(
    policy.workflow.stages.map((stage) => [stage.id, stage.dependsOn] as const)
  )
  const visiting = new Set<string>()
  const visited = new Set<string>()

  const visit = (stageId: string): boolean => {
    if (visiting.has(stageId)) {
      return true
    }
    if (visited.has(stageId)) {
      return false
    }
    visiting.add(stageId)
    for (const dependency of dependencies.get(stageId) ?? []) {
      if (dependencies.has(dependency) && visit(dependency)) {
        return true
      }
    }
    visiting.delete(stageId)
    visited.add(stageId)
    return false
  }

  return policy.workflow.stages.some((stage) => visit(stage.id))
}

function validateStageV2(
  stage: OrchestrationPlaybookPolicyV2['workflow']['stages'][number],
  stageIndex: number,
  issues: OrchestrationPlaybookValidationIssue[]
): void {
  for (const [access, claims] of Object.entries(stage.pathClaims)) {
    for (const [claimIndex, claim] of claims.entries()) {
      if (isUnsafePathClaim(claim)) {
        issues.push({
          path: `workflow.stages.${stageIndex}.pathClaims.${access}.${claimIndex}`,
          message:
            '경로 claim은 프로젝트 기준 상대 경로여야 하며 상위 디렉터리를 참조할 수 없습니다.'
        })
      }
    }
  }
  const bindingIds = new Set<string>()
  for (const [bindingIndex, binding] of stage.resourceBindings.entries()) {
    const bindingPath = `workflow.stages.${stageIndex}.resourceBindings.${bindingIndex}`
    if (bindingIds.has(binding.id)) {
      issues.push({
        path: `${bindingPath}.id`,
        message: '한 단계 안에서 리소스 연결 ID는 중복될 수 없습니다.'
      })
    }
    bindingIds.add(binding.id)

    for (const [field, value] of Object.entries({
      provider: binding.selector.provider,
      logicalKey: binding.selector.logicalKey,
      sourceHint: binding.selector.sourceHint
    })) {
      if (value && maskMcpSecretText(value) !== value) {
        issues.push({
          path: `${bindingPath}.selector.${field}`,
          message: '리소스 선택자에는 비밀값을 저장할 수 없습니다.'
        })
      }
    }

    const inputNames = new Set<string>()
    for (const [inputIndex, input] of binding.inputs.entries()) {
      const inputPath = `${bindingPath}.inputs.${inputIndex}`
      if (inputNames.has(input.name)) {
        issues.push({
          path: `${inputPath}.name`,
          message: '한 리소스 연결 안에서 입력 이름은 중복될 수 없습니다.'
        })
      }
      inputNames.add(input.name)
      if (SECRET_INPUT_NAME_PATTERN.test(input.name) && input.value.kind !== 'secret-ref') {
        issues.push({
          path: `${inputPath}.value`,
          message: '민감한 리소스 입력은 값 대신 secret-ref를 사용해야 합니다.'
        })
      }
      const storedValue =
        input.value.kind === 'secret-ref' ? input.value.reference : input.value.value
      if (maskMcpSecretText(storedValue) !== storedValue) {
        issues.push({
          path: `${inputPath}.value`,
          message:
            '비밀로 보이는 값은 정책에 저장하지 말고 안전한 secret-ref 식별자를 사용해야 합니다.'
        })
      }
      if (input.value.kind === 'template') {
        for (const variable of templateVariables(input.value.value)) {
          if (!ALLOWED_TEMPLATE_VARIABLES.has(variable)) {
            issues.push({
              path: `${inputPath}.value.value`,
              message: `허용되지 않은 템플릿 변수입니다: ${variable}.`
            })
          }
        }
      }
    }
  }
}

function templateVariables(value: string): string[] {
  return Array.from(value.matchAll(/\$\{([^{}]+)\}/g), (match) => match[1]!.trim())
}

export function isSafeOrchestrationPathClaim(claim: string): boolean {
  return !isUnsafePathClaim(claim)
}

function isUnsafePathClaim(claim: string): boolean {
  return (
    /^[\\/]/.test(claim) ||
    /^[A-Za-z]:[\\/]/.test(claim) ||
    claim.split(/[\\/]/).some((segment) => segment === '..')
  )
}
