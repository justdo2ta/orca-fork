import type { TeamExecution, TeamMember } from '../../shared/agent-team-types'
import type { NativeChatMessage } from '../../shared/native-chat/native-chat-types'
import type { ExactWorkerProviderSession } from '../../shared/orchestration/workers/orchestration-worker-output'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { resolveSessionFilePath } from '../native-chat/session-file-resolver'
import {
  nativeChatLineDecoderForAgent,
  readNativeChatTranscriptTailFile
} from '../native-chat/transcript-tail-reader'

export type TeamTranscriptRuntime = Pick<OrcaRuntimeService, 'getExactWorkerProviderSession'>

export async function readTeamExecutionTranscript(
  runtime: TeamTranscriptRuntime,
  execution: TeamExecution,
  member: TeamMember
): Promise<NativeChatMessage[]> {
  if (!execution.terminalHandle || !execution.startedAt) {
    return []
  }
  const observedAfter = Date.parse(execution.startedAt)
  const session = runtime.getExactWorkerProviderSession(execution.terminalHandle, observedAfter)
  if (!session) {
    return []
  }
  if (session.agent !== member.provider || !matchesRememberedSession(execution, session)) {
    throw new Error('팀원의 실제 실행 신원이 변경되어 결과를 확인할 수 없습니다.')
  }
  const decode = nativeChatLineDecoderForAgent(session.agent)
  if (!decode) {
    throw new Error('이 AI의 실제 대화 기록 읽기는 지원되지 않습니다.')
  }
  const filePath = await resolveSessionFilePath(session.agent, session.providerSession.id, {
    transcriptPath: session.providerSession.transcriptPath
  })
  if (!filePath) {
    return []
  }
  const page = await readNativeChatTranscriptTailFile(filePath, 50, decode, true)
  const after = runtime.getExactWorkerProviderSession(execution.terminalHandle, observedAfter)
  if (!after || !sameSession(session, after)) {
    throw new Error('결과를 읽는 동안 팀원의 실행 신원이 변경되었습니다.')
  }
  execution.providerSession = {
    agent: member.provider,
    id: session.providerSession.id,
    processIncarnation: session.processIncarnation,
    ...(session.providerSession.transcriptPath
      ? { transcriptPath: session.providerSession.transcriptPath }
      : {})
  }
  return page.messages
}

function matchesRememberedSession(
  execution: TeamExecution,
  session: ExactWorkerProviderSession
): boolean {
  const remembered = execution.providerSession
  return (
    !remembered ||
    (remembered.agent === session.agent &&
      remembered.id === session.providerSession.id &&
      remembered.processIncarnation === session.processIncarnation &&
      remembered.transcriptPath === session.providerSession.transcriptPath)
  )
}

function sameSession(a: ExactWorkerProviderSession, b: ExactWorkerProviderSession): boolean {
  return (
    a.agent === b.agent &&
    a.processIncarnation === b.processIncarnation &&
    a.providerSession.key === b.providerSession.key &&
    a.providerSession.id === b.providerSession.id &&
    a.providerSession.transcriptPath === b.providerSession.transcriptPath
  )
}
