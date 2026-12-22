import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dispatch, type HandlerContext } from '../../dispatch/dispatch'
import { RuntimeClientError } from '../../runtime/connection/types'
import { formatCommandHelp } from '../../discovery/help'
import { ORCHESTRATION_TEAM_COMMAND_SPECS } from '../../specs/orchestration-team-specs'
import { AGENT_TEAM_CAPABILITY } from '../../../shared/agent-team-types'

const paneKey = 'tab-qa:11111111-1111-4111-8111-111111111111'
const context = { worktreeId: 'folder:qa-project', sessionId: paneKey }
const terminal = {
  handle: 'term-live',
  tabId: 'tab-qa',
  leafId: '11111111-1111-4111-8111-111111111111',
  worktreeId: context.worktreeId,
  connected: true,
  ptyId: 'pty-qa'
}
const run = {
  id: 'team-run',
  context,
  status: 'completed',
  executions: [{ memberId: 'reviewer', output: 'Actual QA findings', status: 'completed' }]
}
const call = vi.fn()
let output: ReturnType<typeof vi.spyOn>
let resolution = { resolution: 'matched', team: { id: 'saved-qa' }, candidates: [] } as {
  resolution: string
  team: { id: string } | null
  candidates: { id: string }[]
}

function invoke(command: string, flags: Record<string, string> = {}) {
  return dispatch(['orchestration', command], {
    flags: new Map(Object.entries(flags)),
    client: { call, isRemote: true } as unknown as HandlerContext['client'],
    cwd: '/unrelated/client/path',
    json: true
  })
}

beforeEach(() => {
  vi.stubEnv('ORCA_PANE_KEY', paneKey)
  vi.stubEnv('ORCA_TERMINAL_HANDLE', 'term-stale')
  resolution = { resolution: 'matched', team: { id: 'saved-qa' }, candidates: [] }
  output = vi.spyOn(console, 'log').mockImplementation(() => {})
  call.mockReset().mockImplementation(async (method: string) => {
    const results: Record<string, unknown> = {
      'status.get': { capabilities: [AGENT_TEAM_CAPABILITY] },
      'terminal.resolvePane': { terminal: { handle: 'term-live' } },
      'terminal.show': { terminal },
      'agentOrchestration.teamListV3': { teams: [{ id: 'saved-qa', name: 'QA 백엔드 팀' }] },
      'agentOrchestration.teamResolveV3': resolution,
      'agentOrchestration.teamStartV3': { run },
      'agentOrchestration.teamShowV3': { run },
      'agentOrchestration.teamRunsV3': { runs: [run] }
    }
    if (!(method in results)) {
      throw new Error(`Unexpected RPC: ${method}`)
    }
    return { id: 'rpc', ok: true, result: results[method], _meta: { runtimeId: 'host' } }
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('saved Agent Teams from the calling project session', () => {
  it('describes team input and request keys without computer typing instructions', () => {
    const spec = ORCHESTRATION_TEAM_COMMAND_SPECS.find((entry) => entry.path[1] === 'team-start')!
    const help = formatCommandHelp(spec)
    expect(help).toContain('Original user request for the saved Agent Team')
    expect(help).toContain('Stable user request key; reuse on retries')
    expect(help).not.toContain('current focus')
  })

  it('routes catalog and runs through caller identity on the same remote runtime', async () => {
    await invoke('team-list')
    await invoke('team-runs')
    expect(call).toHaveBeenCalledWith('terminal.resolvePane', { paneKey })
    expect(call).toHaveBeenCalledWith('terminal.show', { terminal: 'term-live' })
    expect(call).toHaveBeenCalledWith('agentOrchestration.teamListV3', { context })
    expect(call).toHaveBeenCalledWith('agentOrchestration.teamRunsV3', { context })
  })

  it('resolves the original Korean request without starting any work', async () => {
    await invoke('team-resolve', { input: 'QA 백엔드 팀에게 QA 진행해줘' })
    expect(call).toHaveBeenCalledWith('agentOrchestration.teamResolveV3', {
      context,
      input: 'QA 백엔드 팀에게 QA 진행해줘',
      teamId: undefined
    })
    expect(call.mock.calls.some(([method]) => method === 'agentOrchestration.teamStartV3')).toBe(
      false
    )
  })

  it('preserves the request and both replay keys across retries', async () => {
    const flags = {
      input: 'QA 백엔드 팀에게 QA 진행해줘',
      'request-key': 'user-request-1',
      'retry-request': 'mutation-1'
    }
    await invoke('team-start', flags)
    await invoke('team-start', flags)
    const starts = call.mock.calls.filter(([method]) => method === 'agentOrchestration.teamStartV3')
    expect(starts).toHaveLength(2)
    expect(starts[0]).toEqual(starts[1])
    expect(starts[0]).toEqual([
      'agentOrchestration.teamStartV3',
      { context, input: flags.input, teamId: 'saved-qa', requestKey: 'user-request-1' },
      { orchestrationRequestId: 'mutation-1' }
    ])
  })

  it.each(['ambiguous', 'no_match', 'blocked'])(
    'never starts an unresolved team: %s',
    async (state) => {
      resolution = { resolution: state, team: null, candidates: [{ id: 'candidate' }] }
      await expect(
        invoke('team-start', { input: 'QA 해줘', 'request-key': 'request' })
      ).rejects.toMatchObject({
        code: `team_${state}`,
        data: { candidates: [{ id: 'candidate' }] }
      })
      expect(call.mock.calls.some(([method]) => method === 'agentOrchestration.teamStartV3')).toBe(
        false
      )
    }
  )

  it('requires the stable request key before making any RPC', async () => {
    await expect(invoke('team-start', { input: 'QA 해줘' })).rejects.toThrow()
    expect(call).not.toHaveBeenCalled()
  })

  it('blocks an older runtime before any team or terminal RPC', async () => {
    call.mockResolvedValueOnce({ result: { capabilities: [] } })
    await expect(invoke('team-list')).rejects.toMatchObject({ code: 'team_unsupported' })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('does not fall back to focus or cwd when identity is absent', async () => {
    vi.stubEnv('ORCA_PANE_KEY', '')
    vi.stubEnv('ORCA_TERMINAL_HANDLE', '')
    await expect(invoke('team-list')).rejects.toMatchObject({ code: 'team_caller_required' })
    expect(call).toHaveBeenCalledTimes(1)
  })

  it('validates handle-only sessions and propagates stale handles', async () => {
    vi.stubEnv('ORCA_PANE_KEY', '')
    call.mockResolvedValueOnce({ result: { capabilities: [AGENT_TEAM_CAPABILITY] } })
    call.mockRejectedValueOnce(new RuntimeClientError('terminal_handle_stale', 'Stale caller'))
    await expect(invoke('team-list')).rejects.toMatchObject({ code: 'terminal_handle_stale' })
    expect(call).toHaveBeenLastCalledWith('terminal.show', { terminal: 'term-stale' })
  })

  it.each([
    [{ ...terminal, connected: false }, 'team_caller_unverifiable'],
    [{ ...terminal, tabId: 'other-tab' }, 'team_caller_mismatch']
  ])('refuses an unverifiable or different caller', async (returned, code) => {
    call.mockResolvedValueOnce({ result: { capabilities: [AGENT_TEAM_CAPABILITY] } })
    call.mockResolvedValueOnce({ result: { terminal: { handle: 'term-live' } } })
    call.mockResolvedValueOnce({ result: { terminal: returned } })
    await expect(invoke('team-list')).rejects.toMatchObject({ code })
    expect(call).toHaveBeenCalledTimes(3)
  })

  it('prints actual member results', async () => {
    await invoke('team-show', { id: 'team-run' })
    expect(JSON.parse(output.mock.calls[0][0]).result.run.executions[0].output).toBe(
      'Actual QA findings'
    )
  })

  it('does not expose a run from another session', async () => {
    call.mockResolvedValueOnce({ result: { capabilities: [AGENT_TEAM_CAPABILITY] } })
    call.mockResolvedValueOnce({ result: { terminal: { handle: 'term-live' } } })
    call.mockResolvedValueOnce({ result: { terminal } })
    call.mockResolvedValueOnce({
      result: { run: { ...run, context: { ...context, sessionId: 'other' } } }
    })
    await expect(invoke('team-show', { id: 'other-run' })).rejects.toMatchObject({
      code: 'team_scope_denied'
    })
    expect(output).not.toHaveBeenCalled()
  })
})
