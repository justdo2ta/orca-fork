import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from '../../../../shared/orchestration-playbook-samples'
import { getBuiltInOrchestrationPlaybook } from '../../../../shared/orchestration-playbook-catalog'
import type { OrchestrationRunPolicySnapshot } from '../../../../shared/orchestration-playbook-types'
import { validateOrchestrationPlaybookPolicyAny } from '../../../../shared/orchestration-playbook-validation'
import { findOrchestrationResourceBindingReferences } from '../../../../shared/orchestration-resource-references'
import { buildRunPolicyGuidance } from '../../orchestration/run-policy-guidance'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import { defineMethod } from '../core'
import {
  PlaybookActivateParams,
  PlaybookActivateV2Params,
  PlaybookCloneTemplateParams,
  PlaybookDeactivateParams,
  PlaybookDeleteParams,
  PlaybookDeleteV2Params,
  PlaybookListParams,
  PlaybookPreviewParams,
  PlaybookPromoteV2Params,
  PlaybookResolveParams,
  PlaybookResourceReferencesParams,
  PlaybookSaveParams,
  PlaybookSaveV2Params,
  RunPolicyShowParams
} from '../../../../shared/rpc-contract/orchestration/orchestration-playbooks-params'
import { ORCHESTRATION_RESOURCE_PICKER_METHOD } from './orchestration-resource-picker-method'

export const ORCHESTRATION_PLAYBOOK_METHODS = [
  defineMethod({
    name: 'agentOrchestration.playbookList',
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookListParams,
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
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookSaveV2Params,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().saveOrchestrationPlaybookV2(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookPromoteV2',
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookPromoteV2Params,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().promoteOrchestrationPlaybookToV2(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookSave',
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookSaveParams,
    handler: (params, { runtime }) => ({
      playbook: runtime.getOrchestrationDb().saveOrchestrationPlaybook(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDeleteV2',
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookDeleteV2Params,
    handler: (params, { runtime }) => ({
      deleted: runtime.getOrchestrationDb().deleteOrchestrationPlaybookV2({
        id: params.id,
        expectedRevision: params.expectedRevision
      })
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookCloneTemplate',
    permission: 'workspace',
    share: 'not-shared',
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
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookActivateV2Params,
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
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookDeleteParams,
    handler: (params, { runtime }) => ({
      deleted: runtime.getOrchestrationDb().deleteOrchestrationPlaybook(params)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookDeactivateV2',
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookDeactivateParams,
    handler: (params, { runtime }) => ({
      deactivated: runtime.getOrchestrationDb().clearOrchestrationPlaybookAssignmentV2(params.scope)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookActivate',
    permission: 'workspace',
    share: 'not-shared',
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
    permission: 'workspace',
    share: 'not-shared',
    params: PlaybookDeactivateParams,
    handler: (params, { runtime }) => ({
      deactivated: runtime.getOrchestrationDb().clearOrchestrationPlaybookAssignment(params.scope)
    })
  }),
  defineMethod({
    name: 'agentOrchestration.playbookResolve',
    permission: 'workspace',
    share: 'not-shared',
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
    permission: 'workspace',
    share: 'not-shared',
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
    permission: 'workspace',
    share: 'not-shared',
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
    permission: 'workspace',
    share: 'not-shared',
    params: RunPolicyShowParams,
    handler: (params, { runtime }) =>
      runtime.getOrchestrationDb().inspectRunOrchestrationPolicySnapshot(params.runId)
  })
] as const
