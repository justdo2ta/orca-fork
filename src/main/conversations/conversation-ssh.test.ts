import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import type { ConversationAgentRun } from './conversation-agent-runner'
import {
  probeSshConversationAgent,
  readSshConversationProjectContext,
  runSshConversationAgent
} from './conversation-ssh'

const mocks = vi.hoisted(() => ({
  git: vi.fn(),
  files: vi.fn(),
  localSpawn: vi.fn()
}))
vi.mock('../providers/ssh-git-dispatch', () => ({ requireSshGitProvider: mocks.git }))
vi.mock('../providers/ssh-filesystem-dispatch', () => ({ getSshFilesystemProvider: mocks.files }))
vi.mock('../../shared/child-process/run-process', () => ({
  spawnProcess: mocks.localSpawn,
  runProcess: mocks.localSpawn
}))

const success = {
  stdout: [
    JSON.stringify({
      type: 'item.completed',
      item: { type: 'agent_message', text: 'Remote answer' }
    }),
    JSON.stringify({ type: 'turn.completed' })
  ].join('\n'),
  stderr: '',
  exitCode: 0,
  timedOut: false
}
const settings = { agentCmdOverrides: {} } as GlobalSettings

function request(patch: Partial<ConversationAgentRun & { conversationId: string }> = {}) {
  return {
    conversationId: 'chat',
    agentId: 'codex' as const,
    options: { modelId: 'model', effortId: 'high' },
    cwd: '/remote/project',
    prompt: 'Question',
    signal: new AbortController().signal,
    onText: vi.fn(),
    ...patch
  }
}

function filesystem(contents: Record<string, string> = { 'README.md': 'Project documentation' }) {
  return {
    getTempDir: vi.fn(async () => '/remote/temp'),
    createDirNoClobber: vi.fn().mockResolvedValue(undefined),
    deletePath: vi.fn().mockResolvedValue(undefined),
    realpath: vi.fn(async (path: string) => path),
    stat: vi.fn(async () => ({ type: 'directory', size: 0, mtime: 1 })),
    lstat: vi.fn(async (path: string) =>
      path === '/remote/project'
        ? { type: 'directory', size: 0, mtime: 1 }
        : {
            type: 'file',
            size: Buffer.byteLength(contents[path.split('/').at(-1)!] ?? ''),
            mtime: 1
          }
    ),
    readDir: vi.fn(async () =>
      Object.keys(contents).map((name) => ({ name, isDirectory: false, isSymlink: false }))
    ),
    readFile: vi.fn(async (path: string) => ({
      content: contents[path.split('/').at(-1)!] ?? '',
      isBinary: false
    }))
  }
}

let defaultFiles: ReturnType<typeof filesystem>

describe('SSH conversations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    defaultFiles = filesystem()
    mocks.files.mockReturnValue(defaultFiles)
  })

  it('probes only the selected host and never resolves a local executable', async () => {
    const provider = {
      execNonInteractive: vi.fn().mockResolvedValue({
        ...success,
        stdout: '--ignore-user-config --ignore-rules --json'
      })
    }
    mocks.git.mockReturnValue(provider)
    expect(
      await probeSshConversationAgent('server-two', 'codex', settings, '/remote/project')
    ).toBeNull()
    expect(mocks.git).toHaveBeenCalledWith('server-two')
    expect(provider.execNonInteractive).toHaveBeenCalledWith(
      'codex',
      ['exec', '--help'],
      '/remote/project',
      10_000
    )
    expect(mocks.localSpawn).not.toHaveBeenCalled()
  })

  it('reports old agent capability and rejects command wrapper overrides', async () => {
    const provider = {
      execNonInteractive: vi.fn().mockResolvedValue({ ...success, stdout: '--help' })
    }
    mocks.git.mockReturnValue(provider)
    expect(
      await probeSshConversationAgent('server', 'codex', settings, '/remote/project')
    ).toContain('Update')
    const overridden = { ...settings, agentCmdOverrides: { codex: 'env CUSTOM=value codex' } }
    await expect(runSshConversationAgent('server', request(), overridden)).rejects.toThrow(
      'wrapper'
    )
    expect(provider.execNonInteractive).toHaveBeenCalledTimes(1)
  })

  it('delivers the prompt and options through the remote execution lane, then publishes once', async () => {
    const provider = {
      executeCommitMessagePlan: vi.fn().mockResolvedValue(success),
      cancelNonInteractiveExec: vi.fn().mockResolvedValue(undefined)
    }
    mocks.git.mockReturnValue(provider)
    const args = request()
    await runSshConversationAgent('host-a', args, settings)
    const directory = defaultFiles.createDirNoClobber.mock.calls[0][0]
    expect(directory).toMatch(/^\/remote\/temp\/orca-conversation-[\w-]+$/)
    expect(provider.executeCommitMessagePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        binary: 'codex',
        stdinPayload: 'Question',
        args: expect.arrayContaining(['--model', 'model', 'model_reasoning_effort="high"'])
      }),
      directory,
      180_000,
      'conversation:chat'
    )
    expect(args.onText).toHaveBeenCalledExactlyOnceWith('Remote answer')
    expect(defaultFiles.deletePath).toHaveBeenCalledExactlyOnceWith(directory, true)
    expect(mocks.localSpawn).not.toHaveBeenCalled()
  })

  it('cancels the matching conversation but waits for the execution result', async () => {
    let finish!: (result: typeof success & { canceled?: boolean }) => void
    const provider = {
      executeCommitMessagePlan: vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve
          })
      ),
      cancelNonInteractiveExec: vi.fn().mockResolvedValue(undefined)
    }
    mocks.git.mockReturnValue(provider)
    const controller = new AbortController()
    const promise = runSshConversationAgent(
      'server',
      request({ conversationId: 'one', signal: controller.signal }),
      settings
    )
    let settled = false
    void promise.catch(() => {
      settled = true
    })
    await vi.waitFor(() => expect(provider.executeCommitMessagePlan).toHaveBeenCalledTimes(1))
    const directory = defaultFiles.createDirNoClobber.mock.calls[0][0]
    controller.abort()
    await Promise.resolve()
    expect(provider.cancelNonInteractiveExec).toHaveBeenCalledWith(directory, 'conversation:one')
    expect(settled).toBe(false)
    expect(defaultFiles.deletePath).not.toHaveBeenCalled()
    finish({ ...success, canceled: true })
    await expect(promise).rejects.toThrow('stopped')
    expect(defaultFiles.deletePath).toHaveBeenCalledExactlyOnceWith(directory, true)
  })

  it('keeps conversation lanes separate when they share a remote project', async () => {
    const provider = {
      executeCommitMessagePlan: vi.fn().mockResolvedValue(success),
      cancelNonInteractiveExec: vi.fn()
    }
    mocks.git.mockReturnValue(provider)
    await Promise.all(
      ['one', 'two'].map((conversationId) =>
        runSshConversationAgent('server', request({ conversationId }), settings)
      )
    )
    expect(provider.executeCommitMessagePlan.mock.calls.map((call) => call[3])).toEqual([
      'conversation:one',
      'conversation:two'
    ])
    expect(new Set(provider.executeCommitMessagePlan.mock.calls.map((call) => call[1])).size).toBe(
      2
    )
  })

  it('preserves unverifiable when transport fails after a stop request', async () => {
    let fail!: (error: Error) => void
    mocks.git.mockReturnValue({
      executeCommitMessagePlan: vi.fn(
        () =>
          new Promise((_resolve, reject) => {
            fail = reject
          })
      ),
      cancelNonInteractiveExec: vi.fn().mockResolvedValue(undefined)
    })
    const controller = new AbortController()
    const pending = runSshConversationAgent(
      'server',
      request({ signal: controller.signal }),
      settings
    )
    await vi.waitFor(() => expect(fail).toBeDefined())
    controller.abort()
    fail(new Error('Connection lost'))
    await expect(pending).rejects.toMatchObject({ code: 'HOST_UNVERIFIABLE' })
    expect(defaultFiles.deletePath).not.toHaveBeenCalled()
  })

  it('does not infer process exit from the relay timeout response', async () => {
    mocks.git.mockReturnValue({
      executeCommitMessagePlan: vi.fn().mockResolvedValue({
        ...success,
        exitCode: null,
        timedOut: true,
        canceled: true
      })
    })
    await expect(runSshConversationAgent('server', request(), settings)).rejects.toMatchObject({
      code: 'HOST_UNVERIFIABLE'
    })
    expect(defaultFiles.deletePath).not.toHaveBeenCalled()
  })

  it('reads selected host files with bounded limits and relative source citations', async () => {
    const provider = filesystem({ 'login.ts': 'export function login() {}', 'README.md': 'Notes' })
    mocks.files.mockReturnValue(provider)
    const result = await readSshConversationProjectContext('host-b', '/remote/project', 'login')
    expect(mocks.files).toHaveBeenCalledWith('host-b')
    expect(provider.readFile).toHaveBeenCalledWith('/remote/project/login.ts', {
      maxTextBytes: 32 * 1024,
      maxBinaryBytes: 32 * 1024
    })
    expect(result.citations[0]).toEqual({ path: 'login.ts', startLine: 1, endLine: 1 })
    expect(result.text).toContain('export function login')
  })

  it('skips symlinks, escaped entries, secrets, binaries and oversized files', async () => {
    const provider = filesystem({
      '.env': 'hidden',
      'secret.json': 'hidden',
      '../escape.ts': 'hidden',
      'linked.ts': 'linked',
      'binary.ts': '\0binary',
      'large.ts': 'x'.repeat(40_000),
      'config.ts': 'api_key="123456789abcdef"',
      'quoted.json': '{"api_key":"PRIVATE_VALUE_12345"}',
      'safe.ts': 'export const safe = true'
    })
    provider.realpath.mockImplementation(async (path) =>
      path.endsWith('linked.ts') ? '/elsewhere/linked.ts' : path
    )
    mocks.files.mockReturnValue(provider)
    const result = await readSshConversationProjectContext('server', '/remote/project', 'safe')
    expect(result.citations.map((citation) => citation.path)).toEqual(['safe.ts'])
    expect(provider.readFile.mock.calls.map((call) => call[0])).not.toContain(
      '/elsewhere/linked.ts'
    )
    expect(provider.readFile.mock.calls.map((call) => call[0])).not.toContain(
      '/remote/project/large.ts'
    )
  })

  it('rejects files replaced by symlinks during the remote read', async () => {
    const provider = filesystem({ 'README.md': 'Notes' })
    const normal = provider.lstat.getMockImplementation()!
    let reads = 0
    provider.lstat.mockImplementation(async (path) => {
      if (path.endsWith('README.md') && ++reads > 1) {
        return { type: 'symlink', size: 5, mtime: 1 }
      }
      return normal(path)
    })
    mocks.files.mockReturnValue(provider)
    expect(
      (await readSshConversationProjectContext('server', '/remote/project', 'Notes')).citations
    ).toEqual([])
  })

  it('fails closed if the file provider or lstat capability is missing', async () => {
    mocks.files.mockReturnValue(undefined)
    await expect(
      readSshConversationProjectContext('server', '/remote/project', 'Question')
    ).rejects.toMatchObject({ code: 'HOST_UNVERIFIABLE' })
    mocks.files.mockReturnValue({})
    await expect(
      readSshConversationProjectContext('server', '/remote/project', 'Question')
    ).rejects.toThrow('Update the remote')
    expect(mocks.localSpawn).not.toHaveBeenCalled()
  })
})
