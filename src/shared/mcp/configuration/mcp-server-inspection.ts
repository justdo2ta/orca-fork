import {
  isMcpConfigInspectionFieldWithinLimit,
  isMcpConfigInspectionNameWithinLimit,
  MCP_CONFIG_INSPECTION_MAX_ENV_FIELDS
} from './mcp-config-inspection-limits'
import type { McpServerIssueCode, McpServerSummary, McpServerTransport } from './mcp-config'

const MASKED_VALUE = '••••••••'
const SENSITIVE_NAME_SOURCE =
  'api[_-]?key|auth|bearer|cookie|credential|password|private[_-]?key|secret|session|token'
const SECRET_TOKEN_SOURCE =
  'sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{12,}|xox[baprse]-[A-Za-z0-9-]{12,}'
const SENSITIVE_ENV_KEY_PATTERN = new RegExp(`(${SENSITIVE_NAME_SOURCE})`, 'i')
const SENSITIVE_ENV_VALUE_PATTERN = new RegExp(`(${SECRET_TOKEN_SOURCE})`)
const SECRET_TOKEN_GLOBAL_PATTERN = new RegExp(SECRET_TOKEN_SOURCE, 'g')
// `&`/`#`에서 값을 끊어 쿼리 파라미터 하나가 URL 나머지를 삼키지 않게 한다.
const SENSITIVE_ASSIGNMENT_PATTERN = new RegExp(
  `([^\\s=&#]*(?:${SENSITIVE_NAME_SOURCE})[^\\s=&#]*=)[^\\s&#]*`,
  'gi'
)
const URL_CREDENTIALS_PATTERN = /^([a-z][a-z0-9+.-]*:\/\/)[^/?#@]*@/i

type BoundedString = { value?: string; oversized: boolean }
type BoundedEnv = { value?: Record<string, string>; oversized: boolean }

export function summarizeMcpServer(name: string, entry: unknown): McpServerSummary {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return invalidServer(name, 'Server entry must be an object.', 'entry-not-object')
  }

  const raw = entry as Record<string, unknown>
  const command = readCommand(raw)
  const url = readUrl(raw)
  const env = inspectMcpEnv(raw.env)
  if (command.oversized) {
    return invalidServer(
      name,
      'Command exceeds the MCP inspection field limit.',
      'command-too-long'
    )
  }
  if (url.oversized) {
    return invalidServer(name, 'URL exceeds the MCP inspection field limit.', 'url-too-long')
  }
  if (env.oversized) {
    return invalidServer(
      name,
      'Environment exceeds the MCP inspection field limits.',
      'env-too-large'
    )
  }

  const transport = resolveTransport(raw, command.value, url.value)
  const enabled = raw.enabled !== false && raw.disabled !== true
  if (transport === 'unknown') {
    return invalidServer(name, 'Missing command or URL.', 'missing-command-or-url', env.value)
  }
  if (transport === 'http' && !url.value) {
    return invalidServer(name, 'Missing URL.', 'missing-url', env.value, transport)
  }
  if (transport === 'stdio' && !command.value) {
    return invalidServer(name, 'Missing command.', 'missing-command', env.value, transport)
  }

  return {
    name,
    transport,
    status: enabled ? 'enabled' : 'disabled',
    command: transport === 'stdio' && command.value ? maskMcpSecretText(command.value) : undefined,
    url: transport === 'http' && url.value ? maskMcpUrl(url.value) : undefined,
    env: env.value
  }
}

export function maskMcpEnv(env: unknown): Record<string, string> | undefined {
  return inspectMcpEnv(env).value
}

export function maskMcpSecretText(value: string): string {
  return value
    .replace(SENSITIVE_ASSIGNMENT_PATTERN, `$1${MASKED_VALUE}`)
    .replace(SECRET_TOKEN_GLOBAL_PATTERN, MASKED_VALUE)
}

/** 서버를 식별하는 scheme·host·path는 남기고 자격 증명만 가린다. */
export function maskMcpUrl(value: string): string {
  return maskMcpSecretText(value.replace(URL_CREDENTIALS_PATTERN, `$1${MASKED_VALUE}@`))
}

function inspectMcpEnv(env: unknown): BoundedEnv {
  if (!env || typeof env !== 'object' || Array.isArray(env)) {
    return { oversized: false }
  }

  const masked: Record<string, string> = {}
  let fields = 0
  for (const key in env) {
    if (!Object.hasOwn(env, key)) {
      continue
    }
    fields += 1
    if (
      fields > MCP_CONFIG_INSPECTION_MAX_ENV_FIELDS ||
      !isMcpConfigInspectionNameWithinLimit(key)
    ) {
      return { oversized: true }
    }
    const rawValue = (env as Record<string, unknown>)[key]
    const value = typeof rawValue === 'string' ? rawValue : String(rawValue)
    if (!isMcpConfigInspectionFieldWithinLimit(value)) {
      return { oversized: true }
    }
    masked[key] =
      SENSITIVE_ENV_KEY_PATTERN.test(key) || SENSITIVE_ENV_VALUE_PATTERN.test(value)
        ? MASKED_VALUE
        : value
  }
  return { value: masked, oversized: false }
}

function readCommand(raw: Record<string, unknown>): BoundedString {
  const value =
    typeof raw.command === 'string'
      ? raw.command
      : Array.isArray(raw.command) && typeof raw.command[0] === 'string'
        ? raw.command[0]
        : undefined
  return boundedString(value)
}

function readUrl(raw: Record<string, unknown>): BoundedString {
  const value =
    typeof raw.url === 'string'
      ? raw.url
      : typeof raw.httpUrl === 'string'
        ? raw.httpUrl
        : undefined
  return boundedString(value)
}

function boundedString(value: string | undefined): BoundedString {
  if (value !== undefined && !isMcpConfigInspectionFieldWithinLimit(value)) {
    return { oversized: true }
  }
  return { value: value?.trim() || undefined, oversized: false }
}

function invalidServer(
  name: string,
  issue: string,
  issueCode: McpServerIssueCode,
  env?: Record<string, string>,
  transport: McpServerTransport = 'unknown'
): McpServerSummary {
  return { name, transport, status: 'invalid', env, issue, issueCode }
}

function resolveTransport(
  raw: Record<string, unknown>,
  command: string | undefined,
  url: string | undefined
): McpServerTransport {
  const { type } = raw
  if (type === 'stdio' || type === 'local') {
    return 'stdio'
  }
  if (type === 'http' || type === 'streamable-http' || type === 'sse' || type === 'remote' || url) {
    return 'http'
  }
  return command ? 'stdio' : 'unknown'
}
