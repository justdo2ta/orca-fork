import { getPresentNonBlankStringFlag } from '../../arguments/flags'
import type { CommandHandler } from '../../dispatch/dispatch'
import { RuntimeClientError } from '../../runtime/connection/types'
import type { RuntimeStatus } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY } from '../../../shared/orchestration/orchestration-runtime-capabilities'
import { getOptionalPositiveIntegerValueFlag } from '../numeric-flags'

type HandlerContext = Parameters<CommandHandler>[0]

export type RunPlaybookSelection = {
  projectId?: string
  playbookId?: string
  expectedPlaybookRevision?: number
}

/** 이전 호스트는 모르는 선택 값을 버리고 정책 없이 실행하므로, 지원 여부를 먼저 확인한다. */
export async function resolveRunPlaybookSelection({
  flags,
  client
}: Pick<HandlerContext, 'flags' | 'client'>): Promise<RunPlaybookSelection> {
  const projectId = getPresentNonBlankStringFlag(flags, 'project-id')
  const playbookId = getPresentNonBlankStringFlag(flags, 'playbook')
  const expectedPlaybookRevision = getOptionalPositiveIntegerValueFlag(flags, 'playbook-revision')
  if (expectedPlaybookRevision !== undefined && !playbookId) {
    throw new RuntimeClientError('invalid_argument', '--playbook-revision requires --playbook.')
  }
  if (!projectId && !playbookId) {
    return {}
  }
  const status = await client.call<RuntimeStatus>('status.get')
  if (!status.result.capabilities?.includes(ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY)) {
    throw new RuntimeClientError(
      'incompatible_runtime',
      'The connected Orca runtime does not support saved orchestration playbooks. Update or restart Orca and try again.'
    )
  }
  return {
    ...(projectId ? { projectId } : {}),
    ...(playbookId ? { playbookId } : {}),
    ...(expectedPlaybookRevision === undefined ? {} : { expectedPlaybookRevision })
  }
}
