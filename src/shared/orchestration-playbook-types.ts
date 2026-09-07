import { z } from 'zod'

export const OrchestrationPlaybookAgentSchema = z.enum(['codex', 'claude', 'grok'])
export type OrchestrationPlaybookAgent = z.infer<typeof OrchestrationPlaybookAgentSchema>

export const OrchestrationPlaybookScopeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('global') }),
  z.object({ kind: z.literal('project'), projectId: z.string().trim().min(1).max(512) })
])
export type OrchestrationPlaybookScope = z.infer<typeof OrchestrationPlaybookScopeSchema>

const WorkerSchema = z.object({
  agent: z.enum(['claude', 'grok']),
  role: z.string().trim().min(1).max(2_000),
  required: z.boolean(),
  access: z.enum(['read-only', 'write']),
  pathRules: z.array(z.string().trim().min(1).max(1_024)).max(50),
  capabilities: z.array(z.string().trim().min(1).max(128)).max(30)
})

const WorkflowStageV1Schema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  agent: OrchestrationPlaybookAgentSchema,
  mode: z.enum(['plan', 'review', 'implementation', 'integration', 'verification']),
  dependsOn: z.array(z.string().trim().min(1).max(80)).max(20)
})

export const AgentResourceExecutionHostSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('run-host') }),
  z.object({
    kind: z.literal('fixed'),
    environmentId: z.string().trim().min(1).max(512)
  })
])

export const AgentResourceSelectorSchema = z.discriminatedUnion('scope', [
  z.object({
    scope: z.literal('run-project'),
    executionHost: AgentResourceExecutionHostSchema,
    provider: z.string().trim().min(1).max(128),
    logicalKey: z.string().trim().min(1).max(512),
    sourceHint: z.string().trim().min(1).max(512).optional()
  }),
  z.object({
    scope: z.literal('global'),
    executionHost: AgentResourceExecutionHostSchema,
    provider: z.string().trim().min(1).max(128),
    logicalKey: z.string().trim().min(1).max(512),
    sourceHint: z.string().trim().min(1).max(512).optional()
  }),
  z.object({
    scope: z.literal('fixed-project'),
    projectId: z.string().trim().min(1).max(512),
    executionHost: AgentResourceExecutionHostSchema,
    provider: z.string().trim().min(1).max(128),
    logicalKey: z.string().trim().min(1).max(512),
    sourceHint: z.string().trim().min(1).max(512).optional()
  })
])
export type AgentResourceSelector = z.infer<typeof AgentResourceSelectorSchema>

export const StageResourceInputSchema = z.object({
  name: z.string().trim().min(1).max(128),
  value: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('literal'), value: z.string().max(4_096) }),
    z.object({ kind: z.literal('template'), value: z.string().min(1).max(4_096) }),
    z.object({
      kind: z.literal('secret-ref'),
      reference: z.string().trim().min(1).max(512)
    })
  ])
})
export type StageResourceInput = z.infer<typeof StageResourceInputSchema>

export const StageResourceBindingSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: z.enum(['skill', 'mcp']),
  selector: AgentResourceSelectorSchema,
  required: z.boolean(),
  approval: z.enum(['inherit', 'before-use']),
  inputs: z.array(StageResourceInputSchema).max(30)
})
export type StageResourceBinding = z.infer<typeof StageResourceBindingSchema>

const WorkflowStageV2Schema = WorkflowStageV1Schema.extend({
  requiredAccess: z.enum(['read-only', 'write']),
  pathClaims: z.object({
    read: z.array(z.string().trim().min(1).max(1_024)).max(50),
    write: z.array(z.string().trim().min(1).max(1_024)).max(50)
  }),
  resourceBindings: z.array(StageResourceBindingSchema).max(30)
})

const PolicyFields = {
  activation: z.enum(['adaptive', 'always', 'manual']),
  coordinator: z.object({
    agent: z.literal('codex'),
    modelPolicy: z.literal('account-default'),
    effort: z.enum(['default', 'low', 'medium', 'high']),
    canWrite: z.boolean()
  }),
  workers: z.array(WorkerSchema).max(8),
  ownership: z.object({
    oneWriterPerFile: z.boolean(),
    overlapPolicy: z.literal('block'),
    transferRequiresHandoff: z.boolean()
  }),
  gates: z.object({
    beforeWrite: z.boolean(),
    beforeMergeOrRelease: z.boolean(),
    onPolicyConflict: z.literal('decision-gate')
  }),
  fallback: z.object({
    enabled: z.boolean(),
    approval: z.enum(['manual', 'verified-automatic']),
    order: z.array(z.enum(['claude', 'grok'])).max(2),
    triggers: z.array(z.enum(['rate-limit', 'confirmed-exit'])).max(2)
  }),
  promptGuidance: z.string().max(12_000)
} as const

export const OrchestrationPlaybookPolicySchema = z.object({
  schemaVersion: z.literal(1),
  ...PolicyFields,
  workflow: z.object({
    strategy: z.enum(['adaptive', 'sequential', 'parallel', 'dag']),
    maxParallel: z.number().int().min(1).max(8),
    stages: z.array(WorkflowStageV1Schema).min(1).max(40)
  })
})
export type OrchestrationPlaybookPolicy = z.infer<typeof OrchestrationPlaybookPolicySchema>

export const OrchestrationPlaybookPolicyV2Schema = z.object({
  schemaVersion: z.literal(2),
  ...PolicyFields,
  workflow: z.object({
    strategy: z.enum(['adaptive', 'sequential', 'parallel', 'dag']),
    maxParallel: z.number().int().min(1).max(8),
    stages: z.array(WorkflowStageV2Schema).min(1).max(40)
  })
})
export type OrchestrationPlaybookPolicyV2 = z.infer<typeof OrchestrationPlaybookPolicyV2Schema>
export const OrchestrationPlaybookPolicyAnySchema = z.discriminatedUnion('schemaVersion', [
  OrchestrationPlaybookPolicySchema,
  OrchestrationPlaybookPolicyV2Schema
])
export type OrchestrationPlaybookPolicyAny = z.infer<typeof OrchestrationPlaybookPolicyAnySchema>

export type OrchestrationPlaybook = {
  id: string
  name: string
  description: string
  revision: number
  origin: 'user'
  sourceTemplateId: string | null
  policy: OrchestrationPlaybookPolicy
  createdAt: string
  updatedAt: string
}

export type OrchestrationPlaybookV2 = Omit<OrchestrationPlaybook, 'policy'> & {
  policy: OrchestrationPlaybookPolicyV2
  sourceV1: { playbookId: string; playbookRevision: number } | null
}

export type UnreadableOrchestrationPlaybook = {
  id: string
  name: string
  description: string
  revision: number
  sourceTemplateId: string | null
  errorCode: 'policy_unreadable'
  error: string
  createdAt: string
  updatedAt: string
}

export type OrchestrationPlaybookTemplate = {
  id: string
  name: string
  description: string
  revision: 1
  origin: 'built-in'
  sourceTemplateId: null
  policy: OrchestrationPlaybookPolicy
  createdAt: null
  updatedAt: null
}

export type OrchestrationPlaybookCatalogEntry =
  | OrchestrationPlaybook
  | OrchestrationPlaybookTemplate

export type OrchestrationPlaybookAssignment = {
  scope: OrchestrationPlaybookScope
  playbookId: string
  playbookRevision: number
  activatedAt: string
  updatedAt: string
}

export type EffectiveOrchestrationPlaybook = {
  source: 'explicit' | 'project' | 'global'
  scope: OrchestrationPlaybookScope
  playbook: OrchestrationPlaybook
}

export type EffectiveOrchestrationPlaybookV2 = {
  source: 'explicit' | 'project' | 'global'
  scope: OrchestrationPlaybookScope
  playbook: OrchestrationPlaybookV2
}

export type EffectiveOrchestrationPlaybookAny =
  | EffectiveOrchestrationPlaybook
  | EffectiveOrchestrationPlaybookV2

const RunPolicySnapshotFields = {
  runId: z.string().trim().min(1).max(512),
  playbookId: z.string().trim().min(1).max(512),
  playbookRevision: z.number().int().min(1),
  playbookName: z.string().min(1).max(160),
  source: z.enum(['explicit', 'project', 'global']),
  scope: OrchestrationPlaybookScopeSchema,
  policyHash: z.string().min(1).max(128),
  createdAt: z.string().min(1).max(128)
} as const

export const OrchestrationRunPolicySnapshotV1Schema = z.object({
  ...RunPolicySnapshotFields,
  policy: OrchestrationPlaybookPolicySchema
})
export type OrchestrationRunPolicySnapshotV1 = z.infer<
  typeof OrchestrationRunPolicySnapshotV1Schema
>

export const OrchestrationRunPolicySnapshotV2Schema = z.object({
  ...RunPolicySnapshotFields,
  policy: OrchestrationPlaybookPolicyV2Schema,
  sourceV1: z
    .object({
      playbookId: z.string().trim().min(1).max(512),
      playbookRevision: z.number().int().min(1)
    })
    .nullable()
})
export type OrchestrationRunPolicySnapshotV2 = z.infer<
  typeof OrchestrationRunPolicySnapshotV2Schema
>

export const OrchestrationRunPolicySnapshotSchema = z.union([
  OrchestrationRunPolicySnapshotV1Schema,
  OrchestrationRunPolicySnapshotV2Schema
])
export type OrchestrationRunPolicySnapshot = z.infer<typeof OrchestrationRunPolicySnapshotSchema>

export type UnreadableOrchestrationRunPolicySnapshot = {
  runId: string
  playbookId: string
  playbookRevision: number
  playbookName: string
  errorCode: 'policy_unreadable'
  error: string
}

export type OrchestrationRunPolicySnapshotInspection = {
  snapshot: OrchestrationRunPolicySnapshot | null
  unreadable: UnreadableOrchestrationRunPolicySnapshot | null
}

export type OrchestrationPlaybookValidationIssue = {
  path: string
  message: string
}
