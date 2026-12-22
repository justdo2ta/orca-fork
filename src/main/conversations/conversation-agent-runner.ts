import { StringDecoder } from 'node:string_decoder'
import { spawnProcess, runProcess } from '@orca/process-host'
import { resolveCliCommand } from '../codex-cli/command'
import { planAgentBinary } from '../../shared/agent-launch/startup/agent-command-plan'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'
import type { ConversationOptions } from '../../shared/conversation-types'
import {
  prepareLocalCommitMessageAgentEnv,
  type CommitMessageAgentEnvironmentResolvers
} from '../text-generation/execution/commit-message-agent-environment'
import { terminateWindowsProcessTree } from '../pty/process-retirement/windows-process-tree-kill'
import {
  conversationAgentArgs,
  conversationAgentHelpArgs,
  conversationAgentHelpSupported
} from './conversation-agent-command'
import { ConversationAgentOutput } from './conversation-agent-output'

export type ConversationAgentRun = {
  agentId: TuiAgent
  options: ConversationOptions
  prompt: string
  cwd: string
  signal: AbortSignal
  onText: (text: string) => void
}

export function resolveConversationBinary(agent: TuiAgent, settings: GlobalSettings): string {
  const plan = planAgentBinary(
    agent,
    settings.agentCmdOverrides[agent],
    process.platform === 'win32' ? 'literal' : 'escape'
  )
  if (!plan.ok) {
    throw new Error(plan.error)
  }
  if (plan.prefixArgs.length > 0) {
    throw new Error('General conversations require an agent executable without wrapper arguments.')
  }
  return resolveCliCommand(plan.binary)
}

export async function probeConversationAgent(
  agent: TuiAgent,
  settings: GlobalSettings
): Promise<string | null> {
  if (agent !== 'claude' && agent !== 'codex') {
    return 'General conversations are not available for this agent yet.'
  }
  try {
    const result = await runProcess({
      program: resolveConversationBinary(agent, settings),
      args: conversationAgentHelpArgs(agent),
      timeoutMs: 10_000,
      maxOutputBytes: 128 * 1024
    })
    return result.code === 0 && conversationAgentHelpSupported(agent, result.stdout)
      ? null
      : 'Update this agent CLI to use general conversations.'
  } catch {
    return 'This agent executable could not be started. Check Agent settings.'
  }
}

export async function runConversationAgent(
  request: ConversationAgentRun,
  settings: GlobalSettings,
  resolvers?: CommitMessageAgentEnvironmentResolvers
): Promise<void> {
  const prepared = await prepareLocalCommitMessageAgentEnv(request.agentId, resolvers)
  if (!prepared.ok) {
    throw new Error('The selected agent account could not be prepared.')
  }
  request.signal.throwIfAborted()
  const env = prepared.env ? { ...prepared.env } : { ...process.env }
  // 질문 실행에 부모 에이전트의 중첩 세션 표시를 전달하지 않는다.
  delete env.CLAUDECODE
  const program = resolveConversationBinary(request.agentId, settings)
  const args = conversationAgentArgs(request.agentId, request.options)
  await new Promise<void>((resolve, reject) => {
    const child = spawnProcess({
      program,
      args,
      cwd: request.cwd,
      env,
      detached: process.platform !== 'win32'
    })
    const decoder = new StringDecoder('utf8')
    const output = new ConversationAgentOutput(request.agentId, request.onText)
    let failure: Error | null = null
    let settled = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    let closeTimer: ReturnType<typeof setTimeout> | undefined
    let stopping = false
    const signalGroup = (signal: NodeJS.Signals): void => {
      if (!child.pid) {
        return
      }
      try {
        process.kill(-child.pid, signal)
      } catch {
        child.kill(signal)
      }
    }
    const stop = (): void => {
      if (stopping || settled) {
        return
      }
      stopping = true
      if (process.platform === 'win32' && child.pid) {
        void terminateWindowsProcessTree(child.pid).catch(() => child.kill())
      } else {
        signalGroup('SIGTERM')
        killTimer = setTimeout(() => signalGroup('SIGKILL'), 2000)
        killTimer.unref()
      }
      closeTimer = setTimeout(() => {
        done(
          Object.assign(
            new Error('Agent execution is unverifiable after stop. Start a new conversation.'),
            { code: 'HOST_UNVERIFIABLE' }
          )
        )
      }, 5000)
    }
    const timeout = setTimeout(() => {
      failure = new Error('The agent response timed out. Try a shorter question.')
      stop()
    }, 180_000)
    const done = (error?: Error): void => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      clearTimeout(killTimer)
      clearTimeout(closeTimer)
      request.signal.removeEventListener('abort', stop)
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }
    request.signal.addEventListener('abort', stop, { once: true })
    child.stdout?.on('data', (chunk: Buffer) => {
      try {
        output.push(decoder.write(chunk))
      } catch (error) {
        failure = error instanceof Error ? error : new Error('Invalid agent response.')
        stop()
      }
    })
    // 오류 원문에는 토큰과 경로가 포함될 수 있어 UI에 그대로 전달하지 않는다.
    child.stderr?.resume()
    for (const stream of [child.stdin, child.stdout, child.stderr]) {
      stream?.on('error', () => {})
    }
    child.on('error', () => {
      if (child.pid) {
        done(
          Object.assign(new Error('Agent execution is unverifiable after a process error.'), {
            code: 'HOST_UNVERIFIABLE'
          })
        )
      } else {
        done(new Error('The agent could not be started. Check Agent settings.'))
      }
    })
    child.on('close', (code) => {
      if (request.signal.aborted) {
        return done(new Error('Question stopped.'))
      }
      if (failure) {
        return done(failure)
      }
      if (code !== 0) {
        return done(new Error('The agent failed. Check its login, model, and usage limits.'))
      }
      try {
        output.push(decoder.end())
        output.finish()
        done()
      } catch (error) {
        done(error instanceof Error ? error : new Error('Invalid agent response.'))
      }
    })
    child.stdin?.end(request.prompt)
    if (request.signal.aborted) {
      stop()
    }
  })
}
