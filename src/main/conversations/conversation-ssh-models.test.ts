import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../shared/global-settings-types'
import { discoverSshConversationModels } from './conversation-ssh-models'

const mocks = vi.hoisted(() => ({
  provider: vi.fn(),
  discover: vi.fn(),
  create: vi.fn(),
  remove: vi.fn()
}))
vi.mock('../providers/ssh-git-dispatch', () => ({ requireSshGitProvider: mocks.provider }))
vi.mock('../text-generation/commit-message-text-generation', () => ({
  discoverCommitMessageModelsRemote: mocks.discover
}))
vi.mock('./conversation-ssh-directory', () => ({
  createSshConversationDirectory: mocks.create,
  removeSshConversationDirectory: mocks.remove
}))

const settings = { agentCmdOverrides: {} } as GlobalSettings
const completed = { exitCode: 0, timedOut: false, stdout: '', stderr: '' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.create.mockResolvedValue('/remote/temp/neutral')
  mocks.remove.mockResolvedValue(undefined)
  mocks.discover.mockImplementation(async (agentId, cwd, execute) => {
    await execute(
      { binary: agentId, args: ['debug', 'models'], stdinPayload: null, label: agentId },
      cwd,
      60_000
    )
    return { success: true, models: [{ id: 'remote-model', label: 'Remote model' }] }
  })
})

describe('SSH conversation model discovery', () => {
  it('uses the selected host and isolated cwd with a unique operation lane', async () => {
    const provider = { executeCommitMessagePlan: vi.fn().mockResolvedValue(completed) }
    mocks.provider.mockReturnValue(provider)
    const results = await Promise.all(
      [1, 2].map(() => discoverSshConversationModels('ssh-a', 'codex', settings))
    )
    expect(results[0]).toMatchObject({ success: true, models: [{ id: 'remote-model' }] })
    expect(mocks.provider).toHaveBeenCalledWith('ssh-a')
    expect(provider.executeCommitMessagePlan).toHaveBeenCalledWith(
      expect.objectContaining({ binary: 'codex', args: ['debug', 'models'] }),
      '/remote/temp/neutral',
      60_000,
      expect.stringMatching(/^conversation-models:/)
    )
    expect(new Set(provider.executeCommitMessagePlan.mock.calls.map((call) => call[3])).size).toBe(
      2
    )
    expect(mocks.remove).toHaveBeenCalledTimes(2)
  })

  it('disables Claude customizations during the model control request', async () => {
    const provider = { executeCommitMessagePlan: vi.fn().mockResolvedValue(completed) }
    mocks.provider.mockReturnValue(provider)
    await discoverSshConversationModels('ssh-b', 'claude', settings)
    const plan = provider.executeCommitMessagePlan.mock.calls[0][0]
    expect(plan.args).toEqual(
      expect.arrayContaining(['--safe-mode', '--strict-mcp-config', '{"mcpServers":{}}'])
    )
    expect(plan.args[plan.args.indexOf('--tools') + 1]).toBe('')
  })

  it.each(['timeout', 'transport'])(
    'retains the isolated directory after an unknown %s result',
    async (failure) => {
      const execute =
        failure === 'timeout'
          ? vi.fn().mockResolvedValue({ ...completed, exitCode: null, timedOut: true })
          : vi.fn().mockRejectedValue(new Error('Host disconnected'))
      mocks.provider.mockReturnValue({ executeCommitMessagePlan: execute })
      await discoverSshConversationModels('ssh-a', 'codex', settings)
      expect(mocks.remove).not.toHaveBeenCalled()
    }
  )

  it('fails without trying any local execution when the remote host is missing', async () => {
    mocks.provider.mockImplementation(() => {
      throw new Error('Offline')
    })
    expect(await discoverSshConversationModels('ssh-a', 'codex', settings)).toMatchObject({
      success: false
    })
    expect(mocks.discover).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
