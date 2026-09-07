export const AGENT_RESOURCE_CATEGORIES = [
  'instructions',
  'skills',
  'mcp',
  'prompts',
  'agent-config',
  'other'
] as const

export type AgentResourceCategory = (typeof AGENT_RESOURCE_CATEGORIES)[number]

export type AgentResourceFile = {
  path: string
  category: AgentResourceCategory
}

export type AgentResourceCollection = {
  files: AgentResourceFile[]
  total: number
  truncated: boolean
}

const AGENT_DIRECTORIES = new Set([
  '.agent',
  '.agents',
  '.claude',
  '.codex',
  '.continue',
  '.cursor',
  '.gemini',
  '.grok',
  '.roo',
  '.windsurf'
])

const INSTRUCTION_FILE_NAMES = new Set([
  'agents.md',
  'agents.override.md',
  'claude.md',
  'codex.md',
  'gemini.md',
  'grok.md'
])

const ROOT_AGENT_CONFIG_NAMES = new Set([
  '.aider.conf.yml',
  '.aider.conf.yaml',
  '.aiderignore',
  '.cursorignore',
  '.mcp.json',
  'claude.json',
  'codex.json',
  'gemini.json',
  'grok.json'
])

const OTHER_AI_FILE_NAMES = new Set([
  'agent-handoff.md',
  'handoff.md',
  'project-handoff.md',
  'project_handoff.md',
  'workstreams.md'
])

export function normalizeAgentResourcePath(value: string): string | null {
  const replaced = value.trim().replace(/\\/g, '/')
  if (
    !replaced ||
    replaced.startsWith('/') ||
    replaced.startsWith('//') ||
    /^[a-z]:/i.test(replaced)
  ) {
    return null
  }
  const normalized = replaced.replace(/^\.\/+/, '').replace(/\/{2,}/g, '/')
  const segments = normalized.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null
  }
  return normalized
}

function followsAgentDirectory(segments: readonly string[], name: string): boolean {
  const index = segments.lastIndexOf(name)
  return index > 0 && AGENT_DIRECTORIES.has(segments[index - 1])
}

function isSkillPath(segments: readonly string[], basename: string): boolean {
  if (basename === 'skill.md') {
    return true
  }
  const root = segments[0]
  return root === 'skills' || root === 'skill-guides' || followsAgentDirectory(segments, 'skills')
}

function isPromptPath(segments: readonly string[], basename: string): boolean {
  if (basename.endsWith('.prompt.md')) {
    return true
  }
  const root = segments[0]
  return (
    root === 'prompts' ||
    followsAgentDirectory(segments, 'prompts') ||
    followsAgentDirectory(segments, 'commands') ||
    (segments[0] === '.github' && segments[1] === 'prompts')
  )
}

function isMcpPath(segments: readonly string[], basename: string): boolean {
  if (segments.includes('mcp-servers')) {
    return true
  }
  const isKnownMcpName =
    basename === '.mcp.json' ||
    basename === 'mcp.json' ||
    /^mcp(?:-config)?\.(?:json|jsonc|ya?ml|toml)$/.test(basename)
  if (!isKnownMcpName) {
    return false
  }
  return (
    segments.length === 1 ||
    segments[0] === '.vscode' ||
    segments.some((segment) => AGENT_DIRECTORIES.has(segment))
  )
}

export function classifyAgentResourcePath(value: string): AgentResourceFile | null {
  const path = normalizeAgentResourcePath(value)
  if (!path) {
    return null
  }
  const segments = path.toLowerCase().split('/')
  const basename = segments.at(-1) ?? ''
  let category: AgentResourceCategory | null = null

  if (
    INSTRUCTION_FILE_NAMES.has(basename) ||
    (segments[0] === '.github' &&
      (basename === 'copilot-instructions.md' || segments[1] === 'instructions'))
  ) {
    category = 'instructions'
  } else if (isMcpPath(segments, basename)) {
    category = 'mcp'
  } else if (isSkillPath(segments, basename)) {
    category = 'skills'
  } else if (isPromptPath(segments, basename)) {
    category = 'prompts'
  } else if (
    segments.some((segment) => AGENT_DIRECTORIES.has(segment)) ||
    (segments[0] === '.github' && segments[1] === 'agents') ||
    (segments.length === 1 && ROOT_AGENT_CONFIG_NAMES.has(basename))
  ) {
    category = 'agent-config'
  } else if (
    OTHER_AI_FILE_NAMES.has(basename) ||
    (segments[0] === '.idea' && basename.includes('aiassistant')) ||
    (segments.length === 1 && /^\.orca\.ya?ml$/.test(basename))
  ) {
    category = 'other'
  }

  return category ? { path, category } : null
}

export function collectAgentResourceFiles(
  paths: readonly string[],
  limit = 500
): AgentResourceCollection {
  const byPath = new Map<string, AgentResourceFile>()
  for (const path of paths) {
    const resource = classifyAgentResourcePath(path)
    if (resource && !byPath.has(resource.path)) {
      byPath.set(resource.path, resource)
    }
  }
  const categoryOrder = new Map(
    AGENT_RESOURCE_CATEGORIES.map((category, index) => [category, index] as const)
  )
  const all = [...byPath.values()].sort((left, right) => {
    const categoryDifference =
      (categoryOrder.get(left.category) ?? 0) - (categoryOrder.get(right.category) ?? 0)
    return categoryDifference || left.path.localeCompare(right.path)
  })
  return { files: all.slice(0, limit), total: all.length, truncated: all.length > limit }
}
