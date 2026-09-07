import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import type { ConversationCitation } from '../../shared/conversation-types'

export type ConversationProjectContext = {
  text: string
  citations: ConversationCitation[]
  truncated: boolean
}

const OMIT_DIRECTORIES = new Set(['node_modules', 'vendor', 'dist', 'out', 'build', 'coverage'])
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.md',
  '.txt',
  '.json',
  '.yaml',
  '.yml',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.swift',
  '.cs',
  '.cpp',
  '.c',
  '.h',
  '.html',
  '.css',
  '.scss',
  '.sql',
  '.toml',
  '.xml',
  '.vue',
  '.svelte',
  '.rb',
  '.php'
])
const SECRET_NAME = /(?:secret|credential|password|token|private[-_]?key|\.lock$)/i
const SECRET_CONTENT =
  /-----BEGIN [\w ]*PRIVATE KEY-----|(?:api[_-]?key|password|secret|access[_-]?token)["']?\s*[=:]\s*["']?[^\s"']{8,}|(?:sk|ghp|github_pat)[_-][\w-]{16,}/i
const MAX_SCAN_BYTES = 256 * 1024
const MAX_CONTEXT_CHARS = 24_000

function contained(root: string, candidate: string): boolean {
  const path = relative(root, candidate)
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

async function discover(root: string): Promise<{ files: string[]; truncated: boolean }> {
  const files: string[] = []
  const pending = [{ path: root, depth: 0 }]
  let visited = 0
  let truncated = false
  while (pending.length > 0 && visited < 2000) {
    const directory = pending.shift()!
    const resolved = await realpath(directory.path)
    if (!contained(root, resolved)) {
      continue
    }
    for await (const entry of await opendir(resolved)) {
      visited += 1
      if (visited > 2000) {
        truncated = true
        break
      }
      if (entry.name.startsWith('.') || entry.isSymbolicLink() || SECRET_NAME.test(entry.name)) {
        continue
      }
      const path = join(resolved, entry.name)
      if (entry.isDirectory() && !OMIT_DIRECTORIES.has(entry.name)) {
        if (directory.depth < 6) {
          pending.push({ path, depth: directory.depth + 1 })
        } else {
          truncated = true
        }
      } else if (entry.isFile() && TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        files.push(path)
      }
    }
  }
  return { files, truncated: truncated || pending.length > 0 }
}

async function readBounded(root: string, path: string, limit: number): Promise<string | null> {
  const resolved = await realpath(path)
  if (!contained(root, resolved) || (await lstat(path)).isSymbolicLink()) {
    return null
  }
  const handle = await open(resolved, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const stat = await handle.stat()
    if (!stat.isFile()) {
      return null
    }
    const buffer = Buffer.alloc(Math.min(limit, stat.size))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    const bytes = buffer.subarray(0, bytesRead)
    if (bytes.includes(0)) {
      return null
    }
    const text = bytes.toString('utf8')
    return SECRET_CONTENT.test(text) ? null : text
  } finally {
    await handle.close()
  }
}

export async function readConversationProjectContext(args: {
  cwd: string
  question: string
}): Promise<ConversationProjectContext> {
  const root = await realpath(args.cwd)
  const { files, truncated: discoveryTruncated } = await discover(root)
  const terms = args.question.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? []
  const pathScore = (path: string): number =>
    terms.filter((term) => relative(root, path).toLowerCase().includes(term)).length
  files.sort((a, b) => pathScore(b) - pathScore(a) || a.localeCompare(b))
  const candidates: { path: string; text: string; score: number; line: number }[] = []
  let remaining = MAX_SCAN_BYTES
  let scanned = 0
  let excerptsTruncated = false
  for (const path of files.slice(0, 128)) {
    if (remaining <= 0) {
      break
    }
    scanned += 1
    const limit = Math.min(32 * 1024, remaining)
    const text = await readBounded(root, path, limit)
    remaining -= text ? Buffer.byteLength(text) : limit
    if (!text) {
      continue
    }
    const lines = text.split('\n')
    excerptsTruncated ||= Buffer.byteLength(text) >= limit || lines.length > 60
    const line = lines.findIndex((value) =>
      terms.some((term) => value.toLowerCase().includes(term))
    )
    candidates.push({ path, text, score: pathScore(path) * 3 + (line !== -1 ? 1 : 0), line })
  }
  candidates.sort((a, b) => b.score - a.score)
  const citations: ConversationCitation[] = []
  const blocks: string[] = []
  let length = 0
  for (const candidate of candidates.slice(0, 8)) {
    const path = relative(root, candidate.path).split(sep).join('/')
    const start = Math.max(0, candidate.line - 10)
    const lines = candidate.text.split('\n').slice(start, start + 60)
    const block = `${path}:${start + 1}-${start + lines.length}\n${lines.map((line, index) => `${start + index + 1}: ${line}`).join('\n')}`
    if (length + block.length > MAX_CONTEXT_CHARS) {
      break
    }
    blocks.push(block)
    citations.push({ path, startLine: start + 1, endLine: start + lines.length })
    length += block.length
  }
  return {
    text: blocks.join('\n\n'),
    citations,
    truncated:
      discoveryTruncated ||
      excerptsTruncated ||
      scanned < files.length ||
      citations.length < candidates.length
  }
}
