import { posix, win32 } from 'node:path'
import { planAgentBinary } from '../../shared/commit-message-plan'
import type { GlobalSettings } from '../../shared/global-settings-types'
import type { TuiAgent } from '../../shared/tui-agent'
import { requireSshGitProvider } from '../providers/ssh-git-dispatch'
import { getSshFilesystemProvider } from '../providers/ssh-filesystem-dispatch'
import type { IFilesystemProvider } from '../providers/types'
import type { ConversationAgentRun } from './conversation-agent-runner'
import {
  conversationAgentArgs,
  conversationAgentHelpArgs,
  conversationAgentHelpSupported
} from './conversation-agent-command'
import { ConversationAgentOutput } from './conversation-agent-output'
import type { ConversationProjectContext } from './conversation-project-context'
import {
  createSshConversationDirectory,
  removeSshConversationDirectory
} from './conversation-ssh-directory'

function hostUnverifiable(): Error {
  return Object.assign(
    new Error(
      'HOST_UNVERIFIABLE: The remote execution host could not be verified. Reconnect before retrying.'
    ),
    {
      code: 'HOST_UNVERIFIABLE'
    }
  )
}

function remotePaths(cwd: string): typeof posix {
  return /^[a-z]:[\\/]|^\\\\/i.test(cwd) ? win32 : posix
}

function remoteBinary(agentId: TuiAgent, settings: GlobalSettings, cwd: string): string {
  const plan = planAgentBinary(
    agentId,
    settings.agentCmdOverrides[agentId],
    remotePaths(cwd) === win32 ? 'literal' : 'escape'
  )
  if (!plan.ok) {
    throw new Error(plan.error)
  }
  if (plan.prefixArgs.length > 0) {
    throw new Error('General conversations require an agent executable without wrapper arguments.')
  }
  // 실행 파일 탐색과 인증 환경은 원격 호스트에 맡긴다.
  return plan.binary
}

export async function probeSshConversationAgent(
  connectionId: string,
  agentId: TuiAgent,
  settings: GlobalSettings,
  cwd: string
): Promise<string | null> {
  if (agentId !== 'claude' && agentId !== 'codex') {
    return 'General conversations are not available for this agent yet.'
  }
  let binary: string
  try {
    binary = remoteBinary(agentId, settings, cwd)
  } catch {
    return 'Check the remote agent executable setting; wrapper arguments are not supported.'
  }
  try {
    const provider = requireSshGitProvider(connectionId)
    const result = await provider.execNonInteractive(
      binary,
      conversationAgentHelpArgs(agentId),
      cwd,
      10_000
    )
    return result.exitCode === 0 && conversationAgentHelpSupported(agentId, result.stdout)
      ? null
      : 'Update the agent CLI on the selected SSH host to use general conversations.'
  } catch {
    throw hostUnverifiable()
  }
}

export async function runSshConversationAgent(
  connectionId: string,
  args: ConversationAgentRun & { conversationId: string },
  settings: GlobalSettings
): Promise<void> {
  args.signal.throwIfAborted()
  const binary = remoteBinary(args.agentId, settings, args.cwd)
  const plan = {
    binary,
    args: conversationAgentArgs(args.agentId, args.options),
    stdinPayload: args.prompt,
    label: args.agentId
  }
  let provider: ReturnType<typeof requireSshGitProvider>
  try {
    provider = requireSshGitProvider(connectionId)
  } catch {
    throw hostUnverifiable()
  }
  const operation = `conversation:${args.conversationId}`
  const executionDirectory = await createSshConversationDirectory(connectionId)
  args.signal.throwIfAborted()
  const stop = (): void => {
    // 취소 RPC의 완료 대신 실행 응답을 기다려 실제 종료 여부를 확인한다.
    void provider.cancelNonInteractiveExec(executionDirectory, operation).catch(() => {})
  }
  args.signal.addEventListener('abort', stop, { once: true })
  let result: Awaited<ReturnType<typeof provider.executeCommitMessagePlan>>
  try {
    const pending = provider.executeCommitMessagePlan(plan, executionDirectory, 180_000, operation)
    if (args.signal.aborted) {
      stop()
    }
    result = await pending
  } catch {
    throw hostUnverifiable()
  } finally {
    args.signal.removeEventListener('abort', stop)
  }
  if (result.timedOut || (result.exitCode === null && !result.canceled && !result.spawnError)) {
    throw hostUnverifiable()
  }
  await removeSshConversationDirectory(connectionId, executionDirectory)
  if (result.canceled || args.signal.aborted) {
    throw new Error('Question stopped.')
  }
  if (result.spawnError || result.exitCode !== 0) {
    throw new Error('The remote agent failed. Check its login, model, and usage limits.')
  }
  // 기존 SSH 응답은 완성된 결과이므로 토큰 스트리밍으로 표시하지 않는다.
  let completedText = ''
  const output = new ConversationAgentOutput(args.agentId, (text) => {
    completedText = text
  })
  output.push(result.stdout)
  output.finish()
  args.onText(completedText)
}

const SKIP_DIRECTORY = new Set(['node_modules', 'vendor', 'dist', 'out', 'build', 'coverage'])
const TEXT_EXTENSION =
  /\.(?:[cm]?jsx?|tsx?|md|txt|json|ya?ml|py|go|rs|java|kt|swift|cs|cpp|c|h|html|css|scss|sql|toml|xml|vue|svelte|rb|php)$/i
const SECRET_NAME = /secret|credential|password|token|private[-_]?key|\.lock$/i
const SECRET_CONTENT =
  /-----BEGIN [\w ]*PRIVATE KEY-----|(?:api[_-]?key|password|secret|access[_-]?token)["']?\s*[=:]\s*["']?[^\s"']{8,}|(?:sk|ghp|github_pat)[_-][\w-]{16,}/i
const FILE_BYTES = 32 * 1024

function contained(root: string, candidate: string): boolean {
  const paths = remotePaths(root)
  const relative = paths.relative(root, candidate)
  return relative !== '..' && !relative.startsWith(`..${paths.sep}`) && !paths.isAbsolute(relative)
}

async function discoverRemoteFiles(
  provider: IFilesystemProvider,
  root: string
): Promise<{ files: string[]; truncated: boolean }> {
  const paths = remotePaths(root)
  const files: string[] = []
  const pending = [{ path: root, depth: 0 }]
  let directories = 0
  let visited = 0
  let truncated = false
  while (pending.length && directories < 24 && visited < 1024) {
    const directory = pending.shift()!
    directories += 1
    const canonical = await provider.realpath(directory.path)
    if (!contained(root, canonical) || (await provider.lstat!(directory.path)).type === 'symlink') {
      continue
    }
    const entries = await provider.readDir(canonical)
    for (const entry of entries) {
      visited += 1
      if (visited > 1024) {
        truncated = true
        break
      }
      if (
        entry.name.startsWith('.') ||
        /[\\/]/.test(entry.name) ||
        entry.isSymlink ||
        SECRET_NAME.test(entry.name)
      ) {
        continue
      }
      const path = paths.join(canonical, entry.name)
      if (entry.isDirectory && !SKIP_DIRECTORY.has(entry.name)) {
        if (directory.depth < 5) {
          pending.push({ path, depth: directory.depth + 1 })
        } else {
          truncated = true
        }
      } else if (!entry.isDirectory && TEXT_EXTENSION.test(entry.name)) {
        files.push(path)
      }
    }
  }
  return { files, truncated: truncated || pending.length > 0 }
}

async function readRemoteText(
  provider: IFilesystemProvider,
  root: string,
  path: string
): Promise<string | null> {
  const canonical = await provider.realpath(path)
  if (!contained(root, canonical)) {
    return null
  }
  const before = await provider.lstat!(path)
  if (before.type !== 'file' || before.size > FILE_BYTES || before.size <= 0) {
    return null
  }
  const result = await provider.readFile(canonical, {
    maxTextBytes: FILE_BYTES,
    maxBinaryBytes: FILE_BYTES
  })
  const after = await provider.lstat!(path)
  if (
    after.type !== 'file' ||
    after.size !== before.size ||
    after.mtime !== before.mtime ||
    (await provider.realpath(path)) !== canonical ||
    result.isBinary ||
    result.isImage ||
    Buffer.byteLength(result.content) > FILE_BYTES ||
    result.content.includes('\0') ||
    SECRET_CONTENT.test(result.content)
  ) {
    return null
  }
  return result.content
}

async function remoteContext(
  provider: IFilesystemProvider,
  cwd: string,
  question: string
): Promise<ConversationProjectContext> {
  const root = await provider.realpath(cwd)
  const paths = remotePaths(root)
  if (!paths.isAbsolute(root) || (await provider.stat(root)).type !== 'directory') {
    throw new Error('The remote project location is not a directory.')
  }
  const discovered = await discoverRemoteFiles(provider, root)
  const terms = question.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? []
  const score = (path: string): number =>
    terms.filter((term) => paths.relative(root, path).toLowerCase().includes(term)).length
  discovered.files.sort((left, right) => score(right) - score(left) || left.localeCompare(right))
  const context: ConversationProjectContext = {
    text: '',
    citations: [],
    truncated: discovered.truncated
  }
  const blocks: string[] = []
  let length = 0
  let scanned = 0
  for (const path of discovered.files.slice(0, 16)) {
    scanned += 1
    const text = await readRemoteText(provider, root, path)
    if (!text) {
      continue
    }
    const lines = text.split('\n')
    const matched = lines.findIndex((line) =>
      terms.some((term) => line.toLowerCase().includes(term))
    )
    const start = Math.max(0, matched - 10)
    const excerpt = lines.slice(start, start + 60)
    const relative = paths.relative(root, path).split(paths.sep).join('/')
    const block = `${relative}:${start + 1}-${start + excerpt.length}\n${excerpt.map((line, index) => `${start + index + 1}: ${line}`).join('\n')}`
    if (length + block.length > 24_000) {
      context.truncated = true
      break
    }
    blocks.push(block)
    length += block.length
    context.citations.push({
      path: relative,
      startLine: start + 1,
      endLine: start + excerpt.length
    })
    context.truncated ||= excerpt.length < lines.length
    if (blocks.length === 8) {
      break
    }
  }
  context.text = blocks.join('\n\n')
  context.truncated ||= scanned < discovered.files.length
  return context
}

export async function readSshConversationProjectContext(
  connectionId: string,
  cwd: string,
  question: string
): Promise<ConversationProjectContext> {
  const provider = getSshFilesystemProvider(connectionId)
  if (!provider) {
    throw hostUnverifiable()
  }
  if (!provider.lstat) {
    throw new Error('Update the remote Orca host to safely read project context.')
  }
  try {
    return await remoteContext(provider, cwd, question)
  } catch {
    throw hostUnverifiable()
  }
}
