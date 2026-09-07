import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  AGENT_RESOURCE_CONTENT_MAX_BYTES,
  observeAgentResourceContent
} from './agent-resource-content-hash'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'orca-agent-resource-hash-'))
  temporaryDirectories.push(directory)
  return directory
}

describe('agent resource content observation', () => {
  it('hashes bounded regular files without returning their content', async () => {
    const directory = temporaryDirectory()
    const filePath = join(directory, 'SKILL.md')
    const content = '# Review\nSafe content'
    writeFileSync(filePath, content)

    const result = await observeAgentResourceContent(filePath)

    expect(result).toMatchObject({
      availability: 'available',
      contentHash: createHash('sha256').update(content).digest('hex'),
      modifiedAt: expect.any(Number)
    })
    expect(JSON.stringify(result)).not.toContain(content)
  })

  it('distinguishes missing files from invalid oversized resources', async () => {
    const directory = temporaryDirectory()
    const oversizedPath = join(directory, 'oversized.json')
    writeFileSync(oversizedPath, Buffer.alloc(AGENT_RESOURCE_CONTENT_MAX_BYTES + 1))

    await expect(observeAgentResourceContent(join(directory, 'missing'))).resolves.toEqual({
      availability: 'missing',
      contentHash: null,
      modifiedAt: null
    })
    await expect(observeAgentResourceContent(oversizedPath)).resolves.toMatchObject({
      availability: 'invalid',
      contentHash: null
    })
  })

  it('rejects directories as resource content', async () => {
    const directory = temporaryDirectory()
    const nested = join(directory, 'not-a-file')
    mkdirSync(nested)

    await expect(observeAgentResourceContent(nested)).resolves.toMatchObject({
      availability: 'invalid',
      contentHash: null
    })
  })
})
