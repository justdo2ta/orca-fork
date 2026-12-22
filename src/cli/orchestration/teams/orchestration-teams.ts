import type { CommandHandler, HandlerContext } from '../../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../../arguments/flags'
import { printResult } from '../../output/command-result-output'
import { RuntimeClientError } from '../../runtime/connection/types'
import { orchestrationMutationRecoveryError } from '../recovery/orchestration-mutation-recovery'
import {
  AGENT_TEAM_CAPABILITY,
  type TeamContext,
  type TeamResolution,
  type TeamRun
} from '../../../shared/agent-team-types'
import type { RuntimeStatus } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RuntimeTerminalShow } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import { makePaneKey, parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'

async function resolveCallerContext(client: HandlerContext['client']): Promise<TeamContext> {
  const status = await client.call<RuntimeStatus>('status.get')
  if (!status.result.capabilities?.includes(AGENT_TEAM_CAPABILITY)) {
    throw new RuntimeClientError(
      'team_unsupported',
      'This Orca runtime does not support saved Agent Teams. Update and restart the owning runtime.'
    )
  }

  const paneKey = process.env.ORCA_PANE_KEY
  let handle = process.env.ORCA_TERMINAL_HANDLE
  if (paneKey) {
    if (!parsePaneKey(paneKey)) {
      throw new RuntimeClientError('invalid_argument', 'ORCA_PANE_KEY is not a valid caller pane.')
    }
    // 포커스나 cwd 대신 호출한 패널의 현재 터미널만 사용한다.
    const resolved = await client.call<{ terminal: { handle: string } }>('terminal.resolvePane', {
      paneKey
    })
    handle = resolved.result.terminal.handle
  }
  if (!handle) {
    throw new RuntimeClientError(
      'team_caller_required',
      'Run this command inside the requesting Orca project session (ORCA_PANE_KEY or ORCA_TERMINAL_HANDLE is required).'
    )
  }
  const response = await client.call<{ terminal: RuntimeTerminalShow }>('terminal.show', {
    terminal: handle
  })
  const terminal = response.result.terminal
  const sessionId = makePaneKey(terminal.tabId, terminal.leafId)
  if (paneKey && sessionId !== paneKey) {
    throw new RuntimeClientError(
      'team_caller_mismatch',
      'The runtime returned a different caller pane.'
    )
  }
  if (!terminal.connected || !terminal.ptyId || !terminal.worktreeId) {
    throw new RuntimeClientError(
      'team_caller_unverifiable',
      'The requesting project session is unverifiable. Restore its connection before invoking a team.'
    )
  }
  return { worktreeId: terminal.worktreeId, sessionId }
}

function formatTeamResult(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

export const ORCHESTRATION_TEAM_HANDLERS: Record<string, CommandHandler> = {
  'orchestration team-list': async ({ client, json }) => {
    const context = await resolveCallerContext(client)
    const result = await client.call('agentOrchestration.teamListV3', { context })
    printResult(result, json, formatTeamResult)
  },
  'orchestration team-resolve': async ({ client, flags, json }) => {
    const input = getRequiredStringFlag(flags, 'input')
    const context = await resolveCallerContext(client)
    const result = await client.call<TeamResolution>('agentOrchestration.teamResolveV3', {
      context,
      input,
      teamId: getOptionalStringFlag(flags, 'team-id')
    })
    printResult(result, json, formatTeamResult)
  },
  'orchestration team-start': async ({ client, flags, json }) => {
    const input = getRequiredStringFlag(flags, 'input')
    const requestKey = getRequiredStringFlag(flags, 'request-key')
    const context = await resolveCallerContext(client)
    const invocation = { context, input, teamId: getOptionalStringFlag(flags, 'team-id') }
    const resolution = await client.call<TeamResolution>(
      'agentOrchestration.teamResolveV3',
      invocation
    )
    if (resolution.result.resolution !== 'matched' || !resolution.result.team) {
      throw new RuntimeClientError(
        `team_${resolution.result.resolution}`,
        resolution.result.reason ?? 'Select one saved team before starting this request.',
        resolution.result
      )
    }
    try {
      const result = await client.call<{ run: TeamRun }>(
        'agentOrchestration.teamStartV3',
        { ...invocation, teamId: resolution.result.team.id, requestKey },
        {
          orchestrationRequestId: getOptionalStringFlag(flags, 'retry-request')
        }
      )
      printResult(result, json, formatTeamResult)
    } catch (error) {
      throw orchestrationMutationRecoveryError(error)
    }
  },
  'orchestration team-runs': async ({ client, json }) => {
    const context = await resolveCallerContext(client)
    const result = await client.call('agentOrchestration.teamRunsV3', { context })
    printResult(result, json, formatTeamResult)
  },
  'orchestration team-show': async ({ client, flags, json }) => {
    const id = getRequiredStringFlag(flags, 'id')
    const context = await resolveCallerContext(client)
    const result = await client.call<{ run: TeamRun }>('agentOrchestration.teamShowV3', { id })
    if (
      result.result.run.context.worktreeId !== context.worktreeId ||
      result.result.run.context.sessionId !== context.sessionId
    ) {
      throw new RuntimeClientError(
        'team_scope_denied',
        'This team run belongs to another project session.'
      )
    }
    printResult(result, json, formatTeamResult)
  },
  'orchestration team-stop': async ({ client, flags, json }) => {
    const id = getRequiredStringFlag(flags, 'id')
    const result = await client.call<{ run: TeamRun }>('agentOrchestration.teamStopV3', { id })
    printResult(result, json, formatTeamResult)
  }
}
