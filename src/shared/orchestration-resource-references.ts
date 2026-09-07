import { z } from 'zod'
import { AgentResourceSelectorSchema } from './orchestration-playbook-types'
import type {
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookV2
} from './orchestration-playbook-types'

export const OrchestrationResourceReferenceQuerySchema = z
  .object({
    kind: z.enum(['skill', 'mcp', 'file']),
    provider: z.string().trim().min(1).max(128),
    logicalKey: z.string().trim().min(1).max(512),
    sourceHint: z.string().trim().min(1).max(512).optional()
  })
  .strict()

export const OrchestrationResourceBindingReferenceSchema = z
  .object({
    playbookId: z.string().trim().min(1).max(512),
    playbookRevision: z.number().int().min(1),
    playbookName: z.string().min(1).max(160),
    stageId: z.string().trim().min(1).max(80),
    stageName: z.string().trim().min(1).max(160),
    bindingId: z.string().trim().min(1).max(80),
    kind: z.enum(['skill', 'mcp', 'file']),
    selector: AgentResourceSelectorSchema,
    required: z.boolean(),
    approval: z.enum(['inherit', 'always', 'never']),
    inputNames: z.array(z.string().trim().min(1).max(128)).max(30),
    activeScopes: z
      .array(
        z.discriminatedUnion('kind', [
          z.object({ kind: z.literal('global') }),
          z.object({ kind: z.literal('project'), projectId: z.string().trim().min(1).max(512) })
        ])
      )
      .max(1_000)
  })
  .strict()

export const OrchestrationResourceBindingReferenceListSchema = z
  .array(OrchestrationResourceBindingReferenceSchema)
  .max(5_000)

export type OrchestrationResourceReferenceQuery = z.infer<
  typeof OrchestrationResourceReferenceQuerySchema
>
export type OrchestrationResourceBindingReference = z.infer<
  typeof OrchestrationResourceBindingReferenceSchema
>

export function findOrchestrationResourceBindingReferences(args: {
  query: OrchestrationResourceReferenceQuery
  playbooks: readonly OrchestrationPlaybookV2[]
  assignments: readonly OrchestrationPlaybookAssignment[]
}): OrchestrationResourceBindingReference[] {
  const query = OrchestrationResourceReferenceQuerySchema.parse(args.query)
  const assignmentsByPlaybook = new Map<string, OrchestrationPlaybookAssignment[]>()
  for (const assignment of args.assignments) {
    const key = `${assignment.playbookId}\0${assignment.playbookRevision}`
    assignmentsByPlaybook.set(key, [...(assignmentsByPlaybook.get(key) ?? []), assignment])
  }
  const references = args.playbooks.flatMap((playbook) =>
    playbook.policy.workflow.stages.flatMap((stage) =>
      stage.resourceBindings.flatMap((binding): OrchestrationResourceBindingReference[] => {
        if (
          binding.kind !== query.kind ||
          binding.selector.provider !== query.provider ||
          binding.selector.logicalKey !== query.logicalKey ||
          (query.sourceHint !== undefined && binding.selector.sourceHint !== query.sourceHint)
        ) {
          return []
        }
        const assignmentKey = `${playbook.id}\0${playbook.revision}`
        return [
          OrchestrationResourceBindingReferenceSchema.parse({
            playbookId: playbook.id,
            playbookRevision: playbook.revision,
            playbookName: playbook.name,
            stageId: stage.id,
            stageName: stage.name,
            bindingId: binding.id,
            kind: binding.kind,
            selector: binding.selector,
            required: binding.required,
            approval: binding.approval,
            inputNames: binding.inputs.map((input) => input.name),
            activeScopes: (assignmentsByPlaybook.get(assignmentKey) ?? []).map(
              (assignment) => assignment.scope
            )
          })
        ]
      })
    )
  )
  return OrchestrationResourceBindingReferenceListSchema.parse(
    references.sort(
      (left, right) =>
        left.playbookName.localeCompare(right.playbookName) ||
        left.playbookId.localeCompare(right.playbookId) ||
        left.stageId.localeCompare(right.stageId) ||
        left.bindingId.localeCompare(right.bindingId)
    )
  )
}
