import { z } from 'zod'
import {
  OrchestrationPlaybookPolicySchema,
  OrchestrationPlaybookPolicyV2Schema,
  OrchestrationPlaybookScopeSchema
} from '../../orchestration-playbook-types'
import { OrchestrationResourceReferenceQuerySchema } from '../../orchestration-resource-references'
import { OptionalString, requiredString } from '../rpc-param-primitives'

export const PlaybookListParams = z.object({})
export const PlaybookSaveParams = z.object({
  id: OptionalString,
  expectedRevision: z.number().int().min(1).optional(),
  name: requiredString('Missing playbook name'),
  description: z.string().max(2_000).optional(),
  sourceTemplateId: z.union([z.string().trim().min(1).max(512), z.null()]).optional(),
  policy: OrchestrationPlaybookPolicySchema
})
export const PlaybookCloneTemplateParams = z.object({
  templateId: requiredString('Missing template ID'),
  name: OptionalString
})
export const PlaybookSaveV2Params = z.object({
  id: OptionalString,
  expectedRevision: z.number().int().min(0),
  name: requiredString('Missing playbook name'),
  description: z.string().max(2_000).optional(),
  sourceTemplateId: z.union([z.string().trim().min(1).max(512), z.null()]).optional(),
  policy: OrchestrationPlaybookPolicyV2Schema
})
export const PlaybookPromoteV2Params = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1),
  name: OptionalString
})
export const PlaybookDeleteParams = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1).optional()
})
export const PlaybookActivateParams = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1).optional(),
  scope: OrchestrationPlaybookScopeSchema
})
export const PlaybookDeactivateParams = z.object({ scope: OrchestrationPlaybookScopeSchema })
export const PlaybookResolveParams = z
  .object({
    projectId: OptionalString,
    playbookId: OptionalString,
    expectedRevision: z.number().int().min(1).optional()
  })
  .refine((params) => params.expectedRevision === undefined || Boolean(params.playbookId), {
    path: ['expectedRevision'],
    message: 'expectedRevision requires playbookId.'
  })
export const PlaybookPreviewParams = z.object({ id: requiredString('Missing playbook ID') })
export const RunPolicyShowParams = z.object({ runId: requiredString('Missing Run ID') })
export const PlaybookResourceReferencesParams = OrchestrationResourceReferenceQuerySchema
export const PlaybookDeleteV2Params = PlaybookDeleteParams.required({ expectedRevision: true })
export const PlaybookActivateV2Params = PlaybookActivateParams.required({ expectedRevision: true })
