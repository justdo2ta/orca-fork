import { z } from 'zod'
import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import { getBuiltInOrchestrationPlaybook } from '../../../../shared/orchestration-playbook-catalog'
import {
  OrchestrationPlaybookPolicySchema,
  OrchestrationPlaybookPolicyV2Schema,
  OrchestrationPlaybookScopeSchema,
  type OrchestrationRunPolicySnapshot
} from '../../../../shared/orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicyAny } from '../../../../shared/orchestration-playbook-validation'
import {
  findOrchestrationResourceBindingReferences,
  OrchestrationResourceReferenceQuerySchema
} from '../../../../shared/orchestration-resource-references'
import { buildRunPolicyGuidance } from '../../orchestration/run-policy-guidance'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import { defineMethod, type RpcMethod } from '../core'
import { OptionalString, requiredString } from '../schemas'
import { ORCHESTRATION_RESOURCE_PICKER_METHOD } from './orchestration-resource-picker-method'

const EmptyParams = z.object({})
const PlaybookSaveParams = z.object({
  id: OptionalString,
  expectedRevision: z.number().int().min(1).optional(),
  name: requiredString('Missing playbook name'),
  description: z.string().max(2_000).optional(),
  sourceTemplateId: z.union([z.string().trim().min(1).max(512), z.null()]).optional(),
  policy: OrchestrationPlaybookPolicySchema
})
const PlaybookCloneTemplateParams = z.object({
  templateId: requiredString('Missing template ID'),
  name: OptionalString
})
const PlaybookSaveV2Params = z.object({
  id: OptionalString,
  expectedRevision: z.number().int().min(0),
  name: requiredString('Missing playbook name'),
  description: z.string().max(2_000).optional(),
  sourceTemplateId: z.union([z.string().trim().min(1).max(512), z.null()]).optional(),
  policy: OrchestrationPlaybookPolicyV2Schema
})
const PlaybookPromoteV2Params = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1),
  name: OptionalString
})
const PlaybookDeleteParams = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1).optional()
})
const PlaybookActivateParams = z.object({
  id: requiredString('Missing playbook ID'),
  expectedRevision: z.number().int().min(1).optional(),
  scope: OrchestrationPlaybookScopeSchema
})
const PlaybookDeactivateParams = z.object({ scope: OrchestrationPlaybookScopeSchema })
const PlaybookResolveParams = z
  .object({
    projectId: OptionalString,
    playbookId: OptionalString,
    expectedRevision: z.number().int().min(1).optional()
  })
  .refine((params) => params.expectedRevision === undefined || Boolean(params.playbookId), {
    path: ['expectedRevision'],
    message: 'expectedRevision requires playbookId.'
  })
const PlaybookPreviewParams = z.object({ id: requiredString('Missing playbook ID') })
const RunPolicyShowParams = z.object({ runId: requiredString('Missing Run ID') })
const PlaybookResourceReferencesParams = OrchestrationResourceReferenceQuerySchema

export const ORCHESTRATION_PLAYBOOK_METHODS: RpcMethod[] = [
  defineMethod({
    name: 'agentOrchestration.playbookList',
    params: EmptyParams,
    handler: (_params, { runtime }) => {
      const db = runtime.getOrchestrationDb()
      return {
        builtIn: BUILT_IN_ORCHESTRATION_PLAYBOOKS,
        saved: db.listOrchestrationPlaybooks(),
        unreadable: db.listUnreadableOrchestrationPlaybooks(),
        assignments: db.listOrchestrationPlaybookAssignments(),
        savedV2: db.listOrchestrationPlaybooksV2(),
        unreadableV2: db.listUnreadableOrchestrationPlaybooksV2(),
        assignmentsV2: db.listOrchestrationPlaybookAssignmentsV2()
      }
    }
  }),
  defineMethod({
    name: 'agentOrchestration.playbookSaveV2',
    params: PlaybookSaveV2Params,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().saveOrchestrationPlaybookV2(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookPromoteV2',
    params: PlaybookPromoteV2Params,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().promoteOrchestrationPlaybookToV2(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookSave',
    params: PlaybookSaveParams,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().saveOrchestrationPlaybook(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDeleteV2',
    params: PlaybookDeleteParams.required({ expectedRevision: true }),
    handler: (params, { runtime }) => ({
      deleted: runtime.getOrchestrationDb().deleteOrchestrationPlaybookV2({
        id: params.id,
        expectedRevision: params.expectedRevision
      })
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookCloneTemplate',
    params: PlaybookCloneTemplateParams,
    handler: (params, { runtime }) => {
      const template = getBuiltInOrchestrationPlaybook(params.templateId)
      if (!template) {
        throw new OrchestrationError(
          'playbook_template_not_found',
          `Built-in playbook not found: ${params.templateId}`
        )
      }
      return {
        playbook: runtime.getOrchestrationDb().saveOrchestrationPlaybook({
          name: params.name ?? template.name,
          description: template.description,
          sourceTemplateId: template.id,
          policy: template.policy
        })
      }
    }
  }),
  defineMethod({
    name: 'agentOrchestration.playbookActivateV2',
    params: PlaybookActivateParams.required({ expectedRevision: true }),
    handler: (params, { runtime }) => ({
      assignment: runtime.getOrchestrationDb().setOrchestrationPlaybookAssignmentV2({
        scope: params.scope,
        playbookId: params.id,
        expectedRevision: params.expectedRevision
      })
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDelete',
    params: PlaybookDeleteParams,
    handler: (params, { runtime }) => ({
      deleted: runtime.getOrchestrationDb().deleteOrchestrationPlaybook(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDeactivateV2',
    params: PlaybookDeactivateParams,
    handler: (params, { runtime }) => ({
      deactivated: runtime.getOrchestrationDb().clearOrchestrationPlaybookAssignmentV2(params.scope)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookActivate',
    params: PlaybookActivateParams,
    handler: (params, { runtime }) => ({
      assignment: runtime.getOrchestrationDb().setOrchestrationPlaybookAssignment({
        scope: params.scope,
        playbookId: params.id,
        expectedRevision: params.expectedRevision
      })
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDeactivate',
    params: PlaybookDeactivateParams,
    handler: (params, { runtime }) => ({
      deactivated: runtime.getOrchestrationDb().clearOrchestrationPlaybookAssignment(params.scope)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookResolve',
    params: PlaybookResolveParams,
    handler: (params, { runtime }) => ({
      effective:
        runtime.getOrchestrationDb().resolveEffectiveOrchestrationPlaybookAny({
          ...(params.projectId ? { projectId: params.projectId } : {}),
          ...(params.playbookId ? { explicitPlaybookId: params.playbookId } : {}),
          ...(params.expectedRevision === undefined
            ? {}
            : { expectedRevision: params.expectedRevision })
        }) ?? null
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookPreview',
    params: PlaybookPreviewParams,
    handler: (params, { runtime }) => {
      const playbook =
        runtime.getOrchestrationDb().getOrchestrationPlaybookV2(params.id) ??
        runtime.getOrchestrationDb().getOrchestrationPlaybook(params.id) ??
        getBuiltInOrchestrationPlaybook(params.id)
      if (!playbook) {
        throw new Error(`Playbook not found: ${params.id}`)
      }
      const issues = validateOrchestrationPlaybookPolicyAny(playbook.policy)
      const snapshotBase = {
        runId: 'preview',
        playbookId: playbook.id,
        playbookRevision: playbook.revision,
        playbookName: playbook.name,
        source: 'explicit' as const,
        scope: { kind: 'global' as const },
        policyHash: 'preview',
        createdAt: new Date(0).toISOString()
      }
      const snapshot: OrchestrationRunPolicySnapshot =
        playbook.policy.schemaVersion === 2
          ? {
              ...snapshotBase,
              policy: playbook.policy,
              sourceV1: 'sourceV1' in playbook ? playbook.sourceV1 : null
            }
          : { ...snapshotBase, policy: playbook.policy }
      return {
        playbook,
        issues,
        coordinatorGuidance: buildRunPolicyGuidance(snapshot),
        workerGuidance: {
          claude: buildRunPolicyGuidance(snapshot, 'claude') ?? '',
          grok: buildRunPolicyGuidance(snapshot, 'grok') ?? ''
        }
      }
    }
  }),
  defineMethod({
    name: 'agentOrchestration.playbookResourceReferences',
    params: PlaybookResourceReferencesParams,
    handler: (params, { runtime }) => {
      const db = runtime.getOrchestrationDb()
      return {
        references: findOrchestrationResourceBindingReferences({
          query: params,
          playbooks: db.listOrchestrationPlaybooksV2(),
          assignments: db.listOrchestrationPlaybookAssignmentsV2()
        })
      }
    }
  }),
  ORCHESTRATION_RESOURCE_PICKER_METHOD,
  defineMethod({
    name: 'agentOrchestration.runPolicyShow',
    params: RunPolicyShowParams,
    handler: (params, { runtime }) =>
      runtime.getOrchestrationDb().inspectRunOrchestrationPolicySnapshot(params.runId)
  })
]
