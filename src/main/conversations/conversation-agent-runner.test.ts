import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { runConversationAgent } from './conversation-agent-runner'

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), prepare: vi.fn() }))
vi.mock('../../shared/child-process/run-process', () => ({
  spawnProcess: mocks.spawn,
  runProcess: vi.fn()
}))
vi.mock('../codex-cli/command', () => ({ resolveCliCommand: (value: string) => value }))
vi.mock('../text-generation/commit-message-agent-environment', () => ({
  prepareLocalCommitMessageAgentEnv: mocks.prepare
}))

function childProcess() {
  return Object.assign(new EventEmitter(), {
    pid: 123456,
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn()
  })
}

const settings = { agentCmdOverrides: {} } as GlobalSettings
const request = (signal = new AbortController().signal) => ({
  agentId: 'codex' as const,
  options: {},
  cwd: '/conversation',
  prompt: 'hello',
  signal,
  onText: vi.fn()
})

describe('conversation agent process lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.prepare.mockResolvedValue({ ok: true, env: { PATH: '/bin', CODEX_HOME: '/selected' } })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  it('preserves removed account credentials and accepts a completed provider response', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'inherited-fixture')
    vi.stubEnv('CLAUDECODE', 'parent')
    const child = childProcess()
    mocks.spawn.mockReturnValue(child)
    const args = request()
    const pending = runConversationAgent(args, settings)
    await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalled())
    expect(mocks.spawn.mock.calls[0][0].env).toEqual({ PATH: '/bin', CODEX_HOME: '/selected' })
    child.stdout.write('{"type":"item.completed","item":{"type":"agent_message","text":"Hello"}}\n')
    child.stdout.write('{"type":"turn.completed"}\n')
    child.emit('close', 0)
    await pending
    expect(args.onText).toHaveBeenCalledWith('Hello')
  })

  it.skipIf(process.platform === 'win32')(
    'stops the process group and waits for observed close',
    async () => {
      const kill = vi.spyOn(process, 'kill').mockReturnValue(true)
      const child = childProcess()
      mocks.spawn.mockReturnValue(child)
      const controller = new AbortController()
      const pending = runConversationAgent(request(controller.signal), settings)
      const rejected = expect(pending).rejects.toThrow('stopped')
      await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalled())
      expect(mocks.spawn.mock.calls[0][0].detached).toBe(true)
      controller.abort()
      expect(kill).toHaveBeenCalledWith(-child.pid, 'SIGTERM')
      await vi.advanceTimersByTimeAsync(2000)
      expect(kill).toHaveBeenCalledWith(-child.pid, 'SIGKILL')
      child.emit('close', null)
      await rejected
      expect(vi.getTimerCount()).toBe(0)
    }
  )

  it('does not infer process exit from an error after a PID was assigned', async () => {
    const child = childProcess()
    mocks.spawn.mockReturnValue(child)
    const pending = runConversationAgent(request(), settings)
    const rejected = expect(pending).rejects.toMatchObject({ code: 'HOST_UNVERIFIABLE' })
    await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalled())
    child.emit('error', new Error('kill EPERM'))
    await rejected
  })

  it.skipIf(process.platform === 'win32')(
    'reports unverifiable when stop cannot observe process close',
    async () => {
      vi.spyOn(process, 'kill').mockReturnValue(true)
      mocks.spawn.mockReturnValue(childProcess())
      const controller = new AbortController()
      const pending = runConversationAgent(request(controller.signal), settings)
      const rejected = expect(pending).rejects.toMatchObject({ code: 'HOST_UNVERIFIABLE' })
      await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalled())
      controller.abort()
      await vi.advanceTimersByTimeAsync(5000)
      await rejected
      expect(vi.getTimerCount()).toBe(0)
    }
  )
})
