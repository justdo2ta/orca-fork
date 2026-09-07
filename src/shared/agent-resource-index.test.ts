import { describe, expect, it } from 'vitest'
import {
  AgentResourceDescriptorSchema,
  AgentResourceSelectorResolutionSchema,
  buildAgentResourceDescriptorId
} from './agent-resource-index'

function descriptor(overrides: Record<string, unknown> = {}) {
  return {
    id: 'local:project:skill:codex:review',
    logicalKey: 'review',
    kind: 'skill',
    scope: 'project',
    projectId: 'project-1',
    executionHostId: 'local',
    provider: 'codex',
    displayName: 'Review',
    sourceHint: 'project-codex',
    relativePath: '.agents/skills/review/SKILL.md',
    contentHash: 'a'.repeat(64),
    modifiedAt: 1_777_777_777_000,
    availability: 'available',
    evidence: 'skill-discovery',
    ...overrides
  }
}

describe('agent resource index contracts', () => {
  it('keeps project scope and project identity coherent', () => {
    expect(AgentResourceDescriptorSchema.safeParse(descriptor()).success).toBe(true)
    expect(
      AgentResourceDescriptorSchema.safeParse(
        descriptor({ scope: 'global', projectId: 'project-1' })
      ).success
    ).toBe(false)
    expect(
      AgentResourceDescriptorSchema.safeParse(descriptor({ scope: 'project', projectId: null }))
        .success
    ).toBe(false)
  })

  it('rejects absolute, traversing, and non-canonical content hashes', () => {
    for (const relativePath of ['/tmp/SKILL.md', 'C:\\tmp\\SKILL.md', '../secret']) {
      expect(AgentResourceDescriptorSchema.safeParse(descriptor({ relativePath })).success).toBe(
        false
      )
    }
    expect(
      AgentResourceDescriptorSchema.safeParse(descriptor({ contentHash: 'A'.repeat(64) })).success
    ).toBe(false)
  })

  it('does not collapse identical logical resources from different hosts', () => {
    const localId = buildAgentResourceDescriptorId({
      executionHostId: 'local',
      scope: 'project',
      projectId: 'project-1',
      provider: 'codex',
      sourceIdentity: '.agents\\skills\\review'
    })
    const wslId = buildAgentResourceDescriptorId({
      executionHostId: 'wsl:Ubuntu',
      scope: 'project',
      projectId: 'project-1',
      provider: 'codex',
      sourceIdentity: '.agents/skills/review'
    })
    const local = descriptor()
    const wsl = descriptor({
      id: 'wsl:Ubuntu:project:skill:codex:review',
      executionHostId: 'wsl:Ubuntu'
    })
    const resolution = AgentResourceSelectorResolutionSchema.parse({
      stageId: 'review',
      bindingId: 'review-skill',
      status: 'ambiguous',
      matches: [local, wsl]
    })

    expect(resolution.matches.map((match) => match.executionHostId)).toEqual([
      'local',
      'wsl:Ubuntu'
    ])
    expect(localId).not.toBe(wslId)
    expect(resolution.matches[0]!.id).not.toBe(resolution.matches[1]!.id)
  })
})
