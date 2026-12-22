import { posix, win32 } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { SkillDiscoveryResult } from '../../shared/skills/discovery/skills'
import { adaptSkillDiscoveryToResourceInventory } from './skill-resource-descriptor-adapter'

function discovery(): SkillDiscoveryResult {
  return {
    scannedAt: Date.parse('2026-08-25T10:00:00.000Z'),
    sources: [
      {
        id: 'home-codex',
        label: 'Codex',
        path: '/home/test/.codex/skills',
        sourceKind: 'home',
        providers: ['codex'],
        owner: 'codex',
        exists: true
      },
      {
        id: 'project-agents',
        label: 'Project agents',
        path: '/workspace/project/.agents/skills',
        sourceKind: 'repo',
        providers: ['agent-skills'],
        owner: null,
        exists: true
      },
      {
        id: 'home-claude',
        label: 'Claude',
        path: '/home/test/.claude/skills',
        sourceKind: 'home',
        providers: ['claude'],
        owner: 'claude',
        exists: true,
        skippedReason: 'unavailable'
      }
    ],
    skills: [
      {
        id: 'skill-review',
        name: 'review',
        description: null,
        providers: ['codex'],
        sourceKind: 'home',
        sourceLabel: 'Codex',
        rootPath: '/home/test/.codex/skills',
        directoryPath: '/home/test/.codex/skills/review',
        skillFilePath: '/home/test/.codex/skills/review/SKILL.md',
        installed: true,
        updatedAt: 100
      },
      {
        id: 'skill-deploy',
        name: 'deploy',
        description: null,
        providers: ['agent-skills'],
        sourceKind: 'repo',
        sourceLabel: 'Project agents',
        rootPath: '/workspace/project/.agents/skills',
        directoryPath: '/workspace/project/.agents/skills/deploy',
        skillFilePath: '/workspace/project/.agents/skills/deploy/SKILL.md',
        installed: true,
        updatedAt: 200
      },
      {
        id: 'skill-last-known',
        name: 'last-known',
        description: null,
        providers: ['claude'],
        sourceKind: 'home',
        sourceLabel: 'Claude',
        rootPath: '/home/test/.claude/skills',
        directoryPath: '/home/test/.claude/skills/last-known',
        skillFilePath: '/home/test/.claude/skills/last-known/SKILL.md',
        installed: true,
        updatedAt: 300
      }
    ]
  }
}

describe('Skill resource descriptor adapter', () => {
  it('maps only registered project and allowlisted global discovery roots', () => {
    const hash = 'a'.repeat(64)
    const result = adaptSkillDiscoveryToResourceInventory({
      discovery: discovery(),
      executionHostId: 'local',
      projects: [{ projectId: 'project-1', rootPath: '/workspace/project' }],
      contentObservations: new Map([
        [
          '/home/test/.codex/skills/review/SKILL.md',
          { availability: 'available', contentHash: hash, modifiedAt: 101 }
        ]
      ]),
      pathApi: posix
    })

    expect(result.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          descriptor: expect.objectContaining({
            logicalKey: 'review',
            scope: 'global',
            projectId: null,
            sourceHint: 'home-codex',
            relativePath: 'review/SKILL.md',
            contentHash: hash,
            evidence: 'filesystem',
            availability: 'available'
          })
        }),
        expect.objectContaining({
          descriptor: expect.objectContaining({
            logicalKey: 'deploy',
            scope: 'project',
            projectId: 'project-1',
            relativePath: '.agents/skills/deploy/SKILL.md'
          })
        }),
        expect.objectContaining({
          descriptor: expect.objectContaining({
            logicalKey: 'last-known',
            availability: 'unverifiable',
            evidence: 'last-known'
          })
        })
      ])
    )
    expect(result.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sourceHint: 'project-agents', projectId: 'project-1' }),
        expect.objectContaining({
          sourceHint: 'home-claude',
          availability: 'unverifiable'
        })
      ])
    )
  })

  it('normalizes Windows relative paths and isolates descriptor IDs by host', () => {
    const windowsDiscovery: SkillDiscoveryResult = {
      scannedAt: Date.parse('2026-08-25T10:00:00.000Z'),
      sources: [
        {
          id: 'project-agents',
          label: 'Project agents',
          path: 'C:\\work\\project\\.agents\\skills',
          sourceKind: 'repo',
          providers: ['agent-skills'],
          owner: null,
          exists: true
        }
      ],
      skills: [
        {
          id: 'skill-review',
          name: 'review',
          description: null,
          providers: ['agent-skills'],
          sourceKind: 'repo',
          sourceLabel: 'Project agents',
          rootPath: 'C:\\work\\project\\.agents\\skills',
          directoryPath: 'C:\\work\\project\\.agents\\skills\\review',
          skillFilePath: 'C:\\work\\project\\.agents\\skills\\review\\SKILL.md',
          installed: true,
          updatedAt: 100
        }
      ]
    }
    const adapt = (executionHostId: string) =>
      adaptSkillDiscoveryToResourceInventory({
        discovery: windowsDiscovery,
        executionHostId,
        projects: [{ projectId: 'project-1', rootPath: 'C:\\work\\project' }],
        pathApi: win32
      }).entries[0]!.descriptor

    expect(adapt('local').relativePath).toBe('.agents/skills/review/SKILL.md')
    expect(adapt('local').id).not.toBe(adapt('wsl:Ubuntu').id)
  })

  it('prefers an available co-owning source over a stale root observation', () => {
    const shared = discovery()
    shared.sources.push({
      ...shared.sources[2]!,
      id: 'shared-claude',
      skippedReason: undefined
    })

    const result = adaptSkillDiscoveryToResourceInventory({
      discovery: shared,
      executionHostId: 'local',
      projects: [],
      pathApi: posix
    })
    const lastKnown = result.entries.find(
      ({ descriptor }) => descriptor.logicalKey === 'last-known'
    )

    expect(lastKnown?.descriptor).toMatchObject({
      sourceHint: 'shared-claude',
      availability: 'available',
      evidence: 'skill-discovery'
    })
  })
})
