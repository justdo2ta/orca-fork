import { z } from 'zod'
import type { AgentResourceSelectorResolution } from './agent-resource-index'
import { collectAccessPathDiagnostics } from './orchestration-playbook-access-path-diagnostics'
import {
  OrchestrationPlaybookPolicyV2Schema,
  type OrchestrationPlaybookScope
} from './orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicyV2 } from './orchestration-playbook-validation'
import { collectResourceBindingDiagnostics } from './orchestration-resource-binding-diagnostics'

export const OrchestrationRemediationSchema = z.object({
  kind: z.enum([
    'select-source',
    'change-agent',
    'change-access',
    'change-path-claim',
    'remove-binding',
    'retry-preflight',
    'open-decision-gate'
  ]),
  label: z.string().trim().min(1).max(512),
  path: z.string().trim().min(1).max(1_024).optional()
})
export type OrchestrationRemediation = z.infer<typeof OrchestrationRemediationSchema>

export const OrchestrationDiagnosticSchema = z.object({
  code: z.string().trim().min(1).max(128),
  severity: z.enum(['blocker', 'warning', 'info']),
  path: z.string().max(1_024),
  stageId: z.string().trim().min(1).max(80).optional(),
  bindingId: z.string().trim().min(1).max(80).optional(),
  message: z.string().trim().min(1).max(2_000),
  evidence: z.array(z.string().max(2_000)).max(50),
  remediation: z.array(OrchestrationRemediationSchema).max(20)
})
export type OrchestrationDiagnostic = z.infer<typeof OrchestrationDiagnosticSchema>

export type DiagnoseOrchestrationPlaybookV2Params = {
  policy: unknown
  scope: OrchestrationPlaybookScope
  phase?: 'authoring' | 'activation'
  runProjectId?: string
  registeredEnvironmentIds?: readonly string[]
  resourceResolutions?: readonly AgentResourceSelectorResolution[]
}

export function diagnoseOrchestrationPlaybookV2(
  params: DiagnoseOrchestrationPlaybookV2Params
): OrchestrationDiagnostic[] {
  const parsed = OrchestrationPlaybookPolicyV2Schema.safeParse(params.policy)
  if (!parsed.success) {
    return parsed.error.issues.map((issue) =>
      OrchestrationDiagnosticSchema.parse({
        code: 'policy_invalid',
        severity: 'blocker',
        path: issue.path.join('.'),
        message: issue.message,
        evidence: [],
        remediation: []
      })
    )
  }

  const policy = parsed.data
  const relationshipDiagnostics = validateOrchestrationPlaybookPolicyV2(policy).map((issue) => ({
    code: issue.path === 'workflow.stages' ? 'workflow_cycle' : 'policy_invalid',
    severity: 'blocker' as const,
    path: issue.path,
    message: issue.message,
    evidence: [],
    remediation: []
  }))
  return [
    ...relationshipDiagnostics,
    ...collectAccessPathDiagnostics(policy, params.phase ?? 'authoring'),
    ...collectResourceBindingDiagnostics(policy, params)
  ].map((diagnostic) => OrchestrationDiagnosticSchema.parse(diagnostic))
}
