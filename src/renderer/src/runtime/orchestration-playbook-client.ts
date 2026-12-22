import {
  ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY,
  ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY
} from '../../../shared/orchestration/orchestration-runtime-capabilities'
import type { RuntimeStatus } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type {
  OrchestrationResourcePickerParams,
  OrchestrationResourcePickerResult
} from '../../../shared/orchestration-resource-picker-contract'
import type {
  EffectiveOrchestrationPlaybookAny,
  OrchestrationPlaybook,
  OrchestrationPlaybookAssignment,
  OrchestrationPlaybookPolicy,
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope,
  OrchestrationPlaybookTemplate,
  OrchestrationPlaybookV2,
  OrchestrationPlaybookValidationIssue,
  UnreadableOrchestrationPlaybook
} from '../../../shared/orchestration-playbook-types'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { callOrchestrationWrite } from './orchestration-write-call'
import { runtimeEnvironmentSupportsCapability } from '@/runtime/rpc/compatibility/runtime-capability-proof'
import type { RuntimeClientTarget } from '../../../shared/remote-runtime/host-catalog/runtime-client-target'

export type OrchestrationPlaybookCatalog = {
  builtIn: OrchestrationPlaybookTemplate[]
  saved: OrchestrationPlaybook[]
  unreadable: UnreadableOrchestrationPlaybook[]
  assignments: OrchestrationPlaybookAssignment[]
  savedV2: OrchestrationPlaybookV2[]
  unreadableV2: UnreadableOrchestrationPlaybook[]
  assignmentsV2: OrchestrationPlaybookAssignment[]
}

export type OrchestrationPlaybookPreview = {
  playbook: OrchestrationPlaybook | OrchestrationPlaybookV2 | OrchestrationPlaybookTemplate
  issues: OrchestrationPlaybookValidationIssue[]
  coordinatorGuidance: string
  workerGuidance: Record<'claude' | 'grok', string>
}

export type OrchestrationPlaybookSaveInput = {
  id?: string
  expectedRevision?: number
  name: string
  description?: string
  sourceTemplateId?: string | null
  policy: OrchestrationPlaybookPolicy
}

export type OrchestrationPlaybookSaveV2Input = {
  id?: string
  expectedRevision: number
  name: string
  description?: string
  sourceTemplateId?: string | null
  policy: OrchestrationPlaybookPolicyV2
}

export type OrchestrationPlaybookSupport = { playbooks: boolean; policyV2: boolean }

export async function getOrchestrationPlaybookSupport(
  target: RuntimeClientTarget
): Promise<OrchestrationPlaybookSupport> {
  if (target.kind === 'environment') {
    const playbooks = await runtimeEnvironmentSupportsCapability(
      target.environmentId,
      ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY
    )
    const policyV2 =
      playbooks &&
      (await runtimeEnvironmentSupportsCapability(
        target.environmentId,
        ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY
      ))
    return { playbooks, policyV2 }
  }
  const status = await callRuntimeRpc<RuntimeStatus>(target, 'status.get')
  return {
    playbooks: status.capabilities?.includes(ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY) === true,
    policyV2: status.capabilities?.includes(ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY) === true
  }
}

export async function supportsOrchestrationPlaybooks(
  target: RuntimeClientTarget
): Promise<boolean> {
  return (await getOrchestrationPlaybookSupport(target)).playbooks
}

export function listOrchestrationPlaybooks(
  target: RuntimeClientTarget
): Promise<OrchestrationPlaybookCatalog> {
  return callRuntimeRpc<Partial<OrchestrationPlaybookCatalog>>(
    target,
    'agentOrchestration.playbookList',
    {}
  ).then((catalog) => ({
    builtIn: catalog.builtIn ?? [],
    saved: catalog.saved ?? [],
    unreadable: catalog.unreadable ?? [],
    assignments: catalog.assignments ?? [],
    savedV2: catalog.savedV2 ?? [],
    unreadableV2: catalog.unreadableV2 ?? [],
    assignmentsV2: catalog.assignmentsV2 ?? []
  }))
}

export function listOrchestrationResourcePickerEntries(
  target: RuntimeClientTarget,
  params: OrchestrationResourcePickerParams,
  signal?: AbortSignal
): Promise<OrchestrationResourcePickerResult> {
  return callRuntimeRpc(target, 'agentOrchestration.resourcePickerList', params, { signal })
}

export async function saveOrchestrationPlaybook(
  target: RuntimeClientTarget,
  input: OrchestrationPlaybookSaveInput
): Promise<OrchestrationPlaybook> {
  const result = await callOrchestrationWrite<{ playbook: OrchestrationPlaybook }>(
    target,
    'agentOrchestration.playbookSave',
    input
  )
  return result.playbook
}

export async function saveOrchestrationPlaybookV2(
  target: RuntimeClientTarget,
  input: OrchestrationPlaybookSaveV2Input
): Promise<OrchestrationPlaybookV2> {
  const result = await callOrchestrationWrite<{ playbook: OrchestrationPlaybookV2 }>(
    target,
    'agentOrchestration.playbookSaveV2',
    input
  )
  return result.playbook
}

export async function promoteOrchestrationPlaybookV2(
  target: RuntimeClientTarget,
  playbook: Pick<OrchestrationPlaybook, 'id' | 'revision'>
): Promise<OrchestrationPlaybookV2> {
  const result = await callOrchestrationWrite<{ playbook: OrchestrationPlaybookV2 }>(
    target,
    'agentOrchestration.playbookPromoteV2',
    { id: playbook.id, expectedRevision: playbook.revision }
  )
  return result.playbook
}

export async function cloneOrchestrationTemplate(
  target: RuntimeClientTarget,
  templateId: string
): Promise<OrchestrationPlaybook> {
  const result = await callOrchestrationWrite<{ playbook: OrchestrationPlaybook }>(
    target,
    'agentOrchestration.playbookCloneTemplate',
    { templateId }
  )
  return result.playbook
}

export async function deleteOrchestrationPlaybook(
  target: RuntimeClientTarget,
  playbook: Pick<OrchestrationPlaybook, 'id' | 'revision'>
): Promise<boolean> {
  const result = await callOrchestrationWrite<{ deleted: boolean }>(
    target,
    'agentOrchestration.playbookDelete',
    { id: playbook.id, expectedRevision: playbook.revision }
  )
  return result.deleted
}

export async function deleteOrchestrationPlaybookV2(
  target: RuntimeClientTarget,
  playbook: Pick<OrchestrationPlaybookV2, 'id' | 'revision'>
): Promise<boolean> {
  const result = await callOrchestrationWrite<{ deleted: boolean }>(
    target,
    'agentOrchestration.playbookDeleteV2',
    { id: playbook.id, expectedRevision: playbook.revision }
  )
  return result.deleted
}

export async function activateOrchestrationPlaybook(
  target: RuntimeClientTarget,
  playbook: Pick<OrchestrationPlaybook, 'id' | 'revision'>,
  scope: OrchestrationPlaybookScope
): Promise<OrchestrationPlaybookAssignment> {
  const result = await callOrchestrationWrite<{ assignment: OrchestrationPlaybookAssignment }>(
    target,
    'agentOrchestration.playbookActivate',
    { id: playbook.id, expectedRevision: playbook.revision, scope }
  )
  return result.assignment
}

export async function activateOrchestrationPlaybookV2(
  target: RuntimeClientTarget,
  playbook: Pick<OrchestrationPlaybookV2, 'id' | 'revision'>,
  scope: OrchestrationPlaybookScope
): Promise<OrchestrationPlaybookAssignment> {
  const result = await callOrchestrationWrite<{ assignment: OrchestrationPlaybookAssignment }>(
    target,
    'agentOrchestration.playbookActivateV2',
    { id: playbook.id, expectedRevision: playbook.revision, scope }
  )
  return result.assignment
}

export async function deactivateOrchestrationPlaybook(
  target: RuntimeClientTarget,
  scope: OrchestrationPlaybookScope
): Promise<boolean> {
  const result = await callOrchestrationWrite<{ deactivated: boolean }>(
    target,
    'agentOrchestration.playbookDeactivate',
    { scope }
  )
  return result.deactivated
}

export async function deactivateOrchestrationPlaybookV2(
  target: RuntimeClientTarget,
  scope: OrchestrationPlaybookScope
): Promise<boolean> {
  const result = await callOrchestrationWrite<{ deactivated: boolean }>(
    target,
    'agentOrchestration.playbookDeactivateV2',
    { scope }
  )
  return result.deactivated
}

export function previewOrchestrationPlaybook(
  target: RuntimeClientTarget,
  id: string
): Promise<OrchestrationPlaybookPreview> {
  return callRuntimeRpc(target, 'agentOrchestration.playbookPreview', { id })
}

export async function resolveOrchestrationPlaybook(
  target: RuntimeClientTarget,
  projectId?: string
): Promise<EffectiveOrchestrationPlaybookAny | null> {
  const result = await callRuntimeRpc<{ effective: EffectiveOrchestrationPlaybookAny | null }>(
    target,
    'agentOrchestration.playbookResolve',
    projectId ? { projectId } : {}
  )
  return result.effective
}
