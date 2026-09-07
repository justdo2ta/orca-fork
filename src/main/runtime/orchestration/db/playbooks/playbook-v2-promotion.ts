import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookV2
} from '../../../../../shared/orchestration-playbook-types'
import { isSafeOrchestrationPathClaim } from '../../../../../shared/orchestration-playbook-validation'
import { OrchestrationError } from '../../orchestration-error'
import type { OrchestrationDb } from '../orchestration-db'
import { assertExpectedRevision } from './playbook-records'

export function promoteOrchestrationPlaybookToV2(
  this: OrchestrationDb,
  params: { id: string; expectedRevision: number; name?: string }
): OrchestrationPlaybookV2 {
  const source = this.getOrchestrationPlaybook(params.id)
  if (!source) {
    throw new OrchestrationError('playbook_not_found', `Playbook not found: ${params.id}`)
  }
  assertExpectedRevision(source, params.expectedRevision, 'promoting')
  const policy: OrchestrationPlaybookPolicyV2 = {
    ...source.policy,
    schemaVersion: 2,
    workflow: {
      ...source.policy.workflow,
      stages: source.policy.workflow.stages.map((stage) => {
        const worker =
          stage.agent === 'codex'
            ? undefined
            : source.policy.workers.find((candidate) => candidate.agent === stage.agent)
        const pathRules = (worker?.pathRules ?? []).filter(isSafeOrchestrationPathClaim)
        return {
          ...stage,
          requiredAccess:
            stage.agent === 'codex'
              ? source.policy.coordinator.canWrite
                ? 'write'
                : 'read-only'
              : (worker?.access ?? 'read-only'),
          pathClaims: {
            read: worker?.access === 'read-only' ? pathRules : [],
            write: worker?.access === 'write' ? pathRules : []
          },
          resourceBindings: []
        }
      })
    }
  }
  return this.saveOrchestrationPlaybookV2({
    expectedRevision: 0,
    name: params.name?.trim() || source.name,
    description: source.description,
    sourceTemplateId: source.sourceTemplateId,
    sourceV1: { playbookId: source.id, playbookRevision: source.revision },
    policy
  })
}

export type OrchestrationPlaybookV2PromotionMethods = {
  promoteOrchestrationPlaybookToV2: typeof promoteOrchestrationPlaybookToV2
}

export function attachOrchestrationPlaybookV2Promotion(ctor: { prototype: object }): void {
  Object.assign(ctor.prototype, { promoteOrchestrationPlaybookToV2 })
}
