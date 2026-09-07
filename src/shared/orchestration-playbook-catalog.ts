import { BUILT_IN_ORCHESTRATION_PLAYBOOKS } from './orchestration-playbook-samples'
import type { OrchestrationPlaybookTemplate } from './orchestration-playbook-types'

export function getBuiltInOrchestrationPlaybook(
  id: string
): OrchestrationPlaybookTemplate | undefined {
  return BUILT_IN_ORCHESTRATION_PLAYBOOKS.find((playbook) => playbook.id === id)
}
