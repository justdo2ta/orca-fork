import { describe, expect, it } from 'vitest'
import {
  classifyAgentResourcePath,
  collectAgentResourceFiles,
  normalizeAgentResourcePath
} from './agent-resource-files'

describe('agent resource files', () => {
  it('classifies project instructions, skills, MCP configs, prompts, and agent config', () => {
    expect(classifyAgentResourcePath('AGENTS.md')?.category).toBe('instructions')
    expect(classifyAgentResourcePath('packages/api/AGENTS.override.md')?.category).toBe(
      'instructions'
    )
    expect(classifyAgentResourcePath('.agents/skills/aws-deploy/SKILL.md')?.category).toBe('skills')
    expect(classifyAgentResourcePath('.vscode/mcp.json')?.category).toBe('mcp')
    expect(classifyAgentResourcePath('.claude/commands/review.md')?.category).toBe('prompts')
    expect(classifyAgentResourcePath('.codex/config.toml')?.category).toBe('agent-config')
  })

  it('normalizes Windows paths but rejects absolute and parent-relative candidates', () => {
    expect(classifyAgentResourcePath('.claude\\skills\\review\\SKILL.md')).toEqual({
      path: '.claude/skills/review/SKILL.md',
      category: 'skills'
    })
    expect(normalizeAgentResourcePath('../AGENTS.md')).toBeNull()
    expect(normalizeAgentResourcePath('/tmp/AGENTS.md')).toBeNull()
    expect(normalizeAgentResourcePath('C:\\repo\\AGENTS.md')).toBeNull()
    expect(normalizeAgentResourcePath('C:repo\\AGENTS.md')).toBeNull()
    expect(normalizeAgentResourcePath('\\\\server\\repo\\AGENTS.md')).toBeNull()
  })

  it('does not classify ordinary product folders that happen to use AI-adjacent words', () => {
    expect(classifyAgentResourcePath('src/skills/payment.ts')).toBeNull()
    expect(classifyAgentResourcePath('src/agents/customer-agent.ts')).toBeNull()
    expect(classifyAgentResourcePath('.github/workflows/ci.yml')).toBeNull()
    expect(classifyAgentResourcePath('src/fixtures/mcp.json')).toBeNull()
    expect(classifyAgentResourcePath('README.md')).toBeNull()
  })

  it('deduplicates, orders, and bounds the visible inventory', () => {
    const collection = collectAgentResourceFiles(
      ['.codex/config.toml', 'AGENTS.md', '.mcp.json', 'AGENTS.md'],
      2
    )
    expect(collection.files.map((file) => file.path)).toEqual(['AGENTS.md', '.mcp.json'])
    expect(collection).toMatchObject({ total: 3, truncated: true })
  })
})
