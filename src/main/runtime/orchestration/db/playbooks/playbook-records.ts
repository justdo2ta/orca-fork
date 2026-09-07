import { createHash } from 'node:crypto'
import {
  OrchestrationPlaybookPolicyAnySchema,
  OrchestrationPlaybookPolicySchema,
  OrchestrationPlaybookPolicyV2Schema,
  type EffectiveOrchestrationPlaybook,
  type OrchestrationPlaybook,
  type OrchestrationPlaybookAssignment,
  type OrchestrationPlaybookPolicyAny,
  type OrchestrationPlaybookPolicyV2,
  type OrchestrationPlaybookPolicy,
  type OrchestrationPlaybookScope,
  type OrchestrationPlaybookV2,
  type OrchestrationRunPolicySnapshot
} from '../../../../../shared/orchestration-playbook-types'
import {
  validateOrchestrationPlaybookPolicy,
  validateOrchestrationPlaybookPolicyAny,
  validateOrchestrationPlaybookPolicyV2
} from '../../../../../shared/orchestration-playbook-validation'
import { OrchestrationError } from '../../orchestration-error'

export type PlaybookRow = {
  id: string
  name: string
  description: string
  revision: number
  source_template_id: string | null
  policy_json: string
  created_at: string
  updated_at: string
}

export type PlaybookV2Row = PlaybookRow & {
  source_v1_playbook_id: string | null
  source_v1_playbook_revision: number | null
}

export type AssignmentRow = {
  scope_kind: 'global' | 'project'
  project_id: string | null
  playbook_id: string
  playbook_revision: number
  activated_at: string
  updated_at: string
}

export type RunPolicySnapshotRow = {
  run_id: string
  playbook_id: string
  playbook_revision: number
  playbook_name: string
  resolution_source: EffectiveOrchestrationPlaybook['source']
  scope_kind: 'global' | 'project'
  project_id: string | null
  policy_hash: string
  policy_json: string
  policy_schema_version: number
  source_v1_playbook_id: string | null
  source_v1_playbook_revision: number | null
  created_at: string
}

export function playbookFromRow(row: PlaybookRow): OrchestrationPlaybook {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    revision: row.revision,
    origin: 'user',
    sourceTemplateId: row.source_template_id,
    policy: parseStoredPolicy(row.policy_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function assignmentFromRow(row: AssignmentRow): OrchestrationPlaybookAssignment {
  return {
    scope:
      row.scope_kind === 'project'
        ? { kind: 'project', projectId: row.project_id as string }
        : { kind: 'global' },
    playbookId: row.playbook_id,
    playbookRevision: row.playbook_revision,
    activatedAt: row.activated_at,
    updatedAt: row.updated_at
  }
}

export function playbookV2FromRow(row: PlaybookV2Row): OrchestrationPlaybookV2 {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    revision: row.revision,
    origin: 'user',
    sourceTemplateId: row.source_template_id,
    sourceV1:
      row.source_v1_playbook_id && row.source_v1_playbook_revision
        ? {
            playbookId: row.source_v1_playbook_id,
            playbookRevision: row.source_v1_playbook_revision
          }
        : null,
    policy: parseStoredPolicyV2(row.policy_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function snapshotFromRow(row: RunPolicySnapshotRow): OrchestrationRunPolicySnapshot {
  const policy = parseStoredPolicyAny(row.policy_json)
  if (policy.schemaVersion !== (row.policy_schema_version ?? 1)) {
    throw new OrchestrationError(
      'policy_unreadable',
      `The saved policy snapshot for Run ${row.run_id} has inconsistent schema metadata.`
    )
  }
  const actualHash = createHash('sha256').update(JSON.stringify(policy)).digest('hex')
  if (actualHash !== row.policy_hash) {
    throw new OrchestrationError(
      'policy_unreadable',
      `The saved policy snapshot for Run ${row.run_id} cannot be verified by this Orca schema. The cause may be version skew or corrupted policy data.`
    )
  }
  const scope: OrchestrationPlaybookScope =
    row.scope_kind === 'project'
      ? { kind: 'project', projectId: row.project_id as string }
      : { kind: 'global' }
  const snapshot = {
    runId: row.run_id,
    playbookId: row.playbook_id,
    playbookRevision: row.playbook_revision,
    playbookName: row.playbook_name,
    source: row.resolution_source,
    scope,
    policyHash: row.policy_hash,
    policy,
    createdAt: row.created_at
  }
  return policy.schemaVersion === 2
    ? {
        ...snapshot,
        policy,
        sourceV1:
          row.source_v1_playbook_id && row.source_v1_playbook_revision
            ? {
                playbookId: row.source_v1_playbook_id,
                playbookRevision: row.source_v1_playbook_revision
              }
            : null
      }
    : { ...snapshot, policy }
}

export function parseAndValidatePolicy(value: unknown): OrchestrationPlaybookPolicy {
  const issues = validateOrchestrationPlaybookPolicy(value)
  if (issues.length > 0) {
    throw new Error(issues.map((issue) => `${issue.path || 'policy'}: ${issue.message}`).join('\n'))
  }
  return OrchestrationPlaybookPolicySchema.parse(value)
}

export function parseStoredPolicy(policyJson: string): OrchestrationPlaybookPolicy {
  try {
    return parseAndValidatePolicy(JSON.parse(policyJson))
  } catch (error) {
    const reason = error instanceof Error ? error.message.split('\n')[0] : 'invalid policy data'
    throw new OrchestrationError(
      'policy_unreadable',
      `A saved orchestration playbook cannot be read (${reason}). Edit, replace, or deactivate it before starting policy-bound work.`
    )
  }
}

export function parseAndValidatePolicyV2(value: unknown): OrchestrationPlaybookPolicyV2 {
  const issues = validateOrchestrationPlaybookPolicyV2(value)
  if (issues.length > 0) {
    throw new OrchestrationError(
      'invalid_argument',
      issues.map((issue) => `${issue.path || 'policy'}: ${issue.message}`).join('\n')
    )
  }
  return OrchestrationPlaybookPolicyV2Schema.parse(value)
}

export function parseStoredPolicyV2(policyJson: string): OrchestrationPlaybookPolicyV2 {
  try {
    return parseAndValidatePolicyV2(JSON.parse(policyJson))
  } catch (error) {
    throw unreadablePolicyError(error)
  }
}

export function parseStoredPolicyAny(policyJson: string): OrchestrationPlaybookPolicyAny {
  try {
    const value: unknown = JSON.parse(policyJson)
    const issues = validateOrchestrationPlaybookPolicyAny(value)
    if (issues.length > 0) {
      throw new Error(
        issues.map((issue) => `${issue.path || 'policy'}: ${issue.message}`).join('\n')
      )
    }
    return OrchestrationPlaybookPolicyAnySchema.parse(value)
  } catch (error) {
    throw unreadablePolicyError(error)
  }
}

function unreadablePolicyError(error: unknown): OrchestrationError {
  const reason = error instanceof Error ? error.message.split('\n')[0] : 'invalid policy data'
  return new OrchestrationError(
    'policy_unreadable',
    `A saved orchestration playbook cannot be read (${reason}). Edit, replace, or deactivate it before starting policy-bound work.`
  )
}

export function scopeKeyFor(scope: OrchestrationPlaybookScope): string {
  return scope.kind === 'global' ? 'global' : `project:${scope.projectId.trim()}`
}

export function assertExpectedRevision(
  playbook: OrchestrationPlaybook | OrchestrationPlaybookV2,
  expectedRevision: number | undefined,
  action: string
): void {
  if (expectedRevision !== undefined && expectedRevision !== playbook.revision) {
    throw new OrchestrationError(
      'playbook_revision_conflict',
      `Playbook ${playbook.id} changed. Reload before ${action}.`
    )
  }
}
