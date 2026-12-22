import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamMember } from '../../shared/agent-team-types'
import type { ExactWorkerProviderSession } from '../../shared/orchestration/workers/orchestration-worker-output'
import { createTeamExecution } from './team-execution-prompt'
import { readTeamExecutionTranscript } from './team-execution-transcript'

const mocked = vi.hoisted(() => ({
  resolvePath: vi.fn(),
  readTail: vi.fn(),
  decode: vi.fn()
}))
vi.mock('../native-chat/session-file-resolver', () => ({
  resolveSessionFilePath: mocked.resolvePath
}))
vi.mock('../native-chat/transcript-tail-reader', () => ({
  nativeChatLineDecoderForAgent: () => mocked.decode,
  readNativeChatTranscriptTailFile: mocked.readTail
}))

const member: TeamMember = {
  memberId: 'member',
  kind: 'main',
  provider: 'codex',
  model: '',
  role: '검수',
  instructions: '',
  required: true,
  persona: { displayName: '지윤', title: '팀장', workStyle: '', tone: '', avatarKey: 'circle' }
}
const session: ExactWorkerProviderSession = {
  agent: 'codex',
  processIncarnation: 'process-one',
  paneKey: 'pane-one',
  observedAt: Date.now(),
  providerSession: {
    key: 'session_id',
    id: 'provider-session',
    transcriptPath: '/host/sessions/session.jsonl'
  }
}

describe('readTeamExecutionTranscript', () => {
  beforeEach(() => {
    mocked.resolvePath.mockReset().mockResolvedValue('/host/sessions/session.jsonl')
    mocked.readTail.mockReset().mockResolvedValue({ messages: [{ id: 'actual-message' }] })
  })

  it('reads only an exact provider session and remembers its process identity', async () => {
    const execution = createTeamExecution(member, 'work')
    execution.startedAt = new Date().toISOString()
    execution.terminalHandle = 'term-one'
    const runtime = { getExactWorkerProviderSession: vi.fn(() => session) }
    expect(await readTeamExecutionTranscript(runtime, execution, member)).toEqual([
      { id: 'actual-message' }
    ])
    expect(runtime.getExactWorkerProviderSession).toHaveBeenCalledTimes(2)
    expect(execution.providerSession).toMatchObject({
      id: 'provider-session',
      processIncarnation: 'process-one'
    })
    expect(mocked.readTail).toHaveBeenCalledWith(
      '/host/sessions/session.jsonl',
      50,
      mocked.decode,
      true
    )
  })

  it('does not look up a local file for an unverified or mismatched provider', async () => {
    const execution = createTeamExecution(member, 'work')
    execution.startedAt = new Date().toISOString()
    execution.terminalHandle = 'term-one'
    const unavailable = { getExactWorkerProviderSession: vi.fn(() => null) }
    expect(await readTeamExecutionTranscript(unavailable, execution, member)).toEqual([])
    const wrongProvider = {
      getExactWorkerProviderSession: vi.fn(() => ({ ...session, agent: 'claude' as const }))
    }
    await expect(readTeamExecutionTranscript(wrongProvider, execution, member)).rejects.toThrow(
      '신원이 변경'
    )
    expect(mocked.resolvePath).not.toHaveBeenCalled()
  })

  it('rejects a process replacement during the read instead of attaching its output to the old persona', async () => {
    const execution = createTeamExecution(member, 'work')
    execution.startedAt = new Date().toISOString()
    execution.terminalHandle = 'term-one'
    const runtime = {
      getExactWorkerProviderSession: vi
        .fn()
        .mockReturnValueOnce(session)
        .mockReturnValueOnce({ ...session, processIncarnation: 'replacement' })
    }
    await expect(readTeamExecutionTranscript(runtime, execution, member)).rejects.toThrow(
      '읽는 동안'
    )
    expect(execution.providerSession).toBeUndefined()
  })
})
