import { z } from 'zod'
import { AgentResourceInventorySchema } from './agent-resource-inventory'
import { normalizeExecutionHostId } from './execution-host'
import {
  OrchestrationPlaybookPolicyV2Schema,
  OrchestrationPlaybookScopeSchema
} from './orchestration-playbook-types'

export const ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY =
  'orchestration.resource-preflight.v1' as const
export const ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD =
  'orchestration.resourcePreflight' as const

const RelayResourceProjectSchema = z
  .object({
    projectId: z.string().trim().min(1).max(512),
    rootPath: z
      .string()
      .min(1)
      .max(32_768)
      .refine((value) => !value.includes('\0'), 'Project root contains a null byte.')
  })
  .strict()

export const OrchestrationResourcePreflightRelayParamsSchema = z
  .object({
    policy: OrchestrationPlaybookPolicyV2Schema,
    scope: OrchestrationPlaybookScopeSchema,
    executionHostId: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .startsWith('ssh:')
      .refine((value) => normalizeExecutionHostId(value) === value, 'Invalid SSH execution host.'),
    projects: z.array(RelayResourceProjectSchema).max(512),
    runProjectId: z.string().trim().min(1).max(512).optional()
  })
  .strict()
  .superRefine((value, context) => {
    const projectIds = new Set<string>()
    for (const [index, project] of value.projects.entries()) {
      if (projectIds.has(project.projectId)) {
        context.addIssue({
          code: 'custom',
          path: ['projects', index, 'projectId'],
          message: 'Project IDs must be unique.'
        })
      }
      projectIds.add(project.projectId)
    }
  })

export const OrchestrationResourcePreflightRelayResultSchema = AgentResourceInventorySchema

export type OrchestrationResourcePreflightRelayParams = z.infer<
  typeof OrchestrationResourcePreflightRelayParamsSchema
>
