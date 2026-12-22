import { createHash } from 'node:crypto'
import {
  AGENT_RESOURCE_CONTENT_MAX_BYTES,
  type AgentResourceContentRead
} from './agent-resource-content-hash'
import { runWslProcess } from '../wsl/execution/wsl-runner'

const WSL_RESOURCE_READ_TIMEOUT_MS = 15_000
const WSL_RESOURCE_READ_MAX_OUTPUT_BYTES = 128 * 1024 * 1024

export async function readWslAgentResourceContents(args: {
  distro: string
  paths: readonly string[]
  signal?: AbortSignal
}): Promise<Map<string, AgentResourceContentRead>> {
  const paths = Array.from(new Set(args.paths))
  if (paths.length === 0) {
    return new Map()
  }
  args.signal?.throwIfAborted()
  const result = await runWslProcess({
    distro: args.distro,
    loginPath: 'none',
    shell: 'bash',
    script: buildWslAgentResourceReadScript(),
    args: paths,
    timeoutMs: WSL_RESOURCE_READ_TIMEOUT_MS,
    maxOutputBytes: WSL_RESOURCE_READ_MAX_OUTPUT_BYTES,
    signal: args.signal
  })
  args.signal?.throwIfAborted()
  if (result.code !== 0 || result.timedOut) {
    throw new Error('agent-resource-wsl-read-failed')
  }
  return parseWslAgentResourceContentOutput(result.stdout, paths)
}

export function buildWslAgentResourceReadScript(): string {
  return [
    'set -u',
    'set -o pipefail',
    'for resource_path do',
    '  if [ ! -e "$resource_path" ]; then',
    `    printf '%s\\0%s\\0' M "$resource_path"`,
    '    continue',
    '  fi',
    '  if [ ! -f "$resource_path" ]; then',
    `    fingerprint=$(stat -Lc '%s|%Y|%y|%i' -- "$resource_path" 2>/dev/null || true)`,
    `    printf '%s\\0%s\\0%s\\0' I "$resource_path" "$fingerprint"`,
    '    continue',
    '  fi',
    `  before=$(stat -Lc '%s|%Y|%y|%i' -- "$resource_path" 2>/dev/null) || { printf '%s\\0%s\\0' U "$resource_path"; continue; }`,
    '  resource_size=${before%%|*}',
    `  if [ "$resource_size" -gt ${AGENT_RESOURCE_CONTENT_MAX_BYTES} ]; then`,
    `    printf '%s\\0%s\\0%s\\0' I "$resource_path" "$before"`,
    '    continue',
    '  fi',
    `  printf '%s\\0%s\\0%s\\0' A "$resource_path" "$before"`,
    `  base64 < "$resource_path" | tr -d '\\n' || exit 1`,
    `  printf '\\0'`,
    `  after=$(stat -Lc '%s|%Y|%y|%i' -- "$resource_path" 2>/dev/null) || exit 1`,
    `  printf '%s\\0' "$after"`,
    'done'
  ].join('\n')
}

export function parseWslAgentResourceContentOutput(
  output: string,
  requestedPaths: readonly string[]
): Map<string, AgentResourceContentRead> {
  const requested = new Set(requestedPaths)
  const reads = new Map<string, AgentResourceContentRead>()
  const fields = output.split('\0')
  let index = 0
  while (index < fields.length && fields[index]) {
    const status = readField(fields, index++)
    const path = readField(fields, index++)
    if (!requested.has(path) || reads.has(path)) {
      throw new Error('WSL resource read returned an unexpected path.')
    }
    if (status === 'M') {
      reads.set(path, missingRead())
      continue
    }
    if (status === 'U') {
      reads.set(path, unverifiableRead())
      continue
    }
    const before = readField(fields, index++)
    if (status === 'I') {
      reads.set(path, invalidRead(modifiedAtFromFingerprint(before)))
      continue
    }
    if (status !== 'A') {
      throw new Error('WSL resource read returned an invalid status.')
    }
    const encodedContent = readField(fields, index++)
    const after = readField(fields, index++)
    if (before !== after) {
      reads.set(path, unverifiableRead())
      continue
    }
    const content = decodeBoundedBase64(encodedContent)
    const modifiedAt = modifiedAtFromFingerprint(after)
    if (modifiedAt === null) {
      throw new Error('WSL resource read returned invalid metadata.')
    }
    reads.set(path, {
      availability: 'available',
      contentHash: createHash('sha256').update(content).digest('hex'),
      modifiedAt,
      content
    })
  }
  if (reads.size !== requested.size) {
    throw new Error('WSL resource read returned an incomplete response.')
  }
  return reads
}

function readField(fields: readonly string[], index: number): string {
  const value = fields[index]
  if (value === undefined) {
    throw new Error('WSL resource read returned an incomplete response.')
  }
  return value
}

function decodeBoundedBase64(value: string): Buffer {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error('WSL resource read returned invalid content encoding.')
  }
  const content = Buffer.from(value, 'base64')
  if (content.byteLength > AGENT_RESOURCE_CONTENT_MAX_BYTES) {
    throw new Error('WSL resource read exceeded the content limit.')
  }
  return content
}

function modifiedAtFromFingerprint(fingerprint: string): number | null {
  const seconds = Number.parseInt(fingerprint.split('|', 3)[1] ?? '', 10)
  return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds * 1000 : null
}

function missingRead(): AgentResourceContentRead {
  return { availability: 'missing', contentHash: null, modifiedAt: null, content: null }
}

function unverifiableRead(): AgentResourceContentRead {
  return { availability: 'unverifiable', contentHash: null, modifiedAt: null, content: null }
}

function invalidRead(modifiedAt: number | null): AgentResourceContentRead {
  return { availability: 'invalid', contentHash: null, modifiedAt, content: null }
}
