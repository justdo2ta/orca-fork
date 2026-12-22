import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildWslAgentResourceReadScript,
  parseWslAgentResourceContentOutput,
  readWslAgentResourceContents
} from './wsl-agent-resource-content'

const { runWslProcessMock } = vi.hoisted(() => ({ runWslProcessMock: vi.fn() }))

vi.mock('../wsl/execution/wsl-runner', () => ({ runWslProcess: runWslProcessMock }))

function response(...fields: string[]): string {
  return `${fields.join('\0')}\0`
}

describe('WSL agent resource content reader', () => {
  beforeEach(() => runWslProcessMock.mockReset())

  it('runs one bounded guest-owned read and hashes stable content', async () => {
    const content = Buffer.from('resource content')
    const fingerprint = '16|1787623200|2026-08-25 10:00:00.000000000 +0000|42'
    runWslProcessMock.mockResolvedValue({
      code: 0,
      timedOut: false,
      stdout: response(
        'A',
        '/home/me/SKILL.md',
        fingerprint,
        content.toString('base64'),
        fingerprint
      ),
      stderr: '',
      environmentResolved: true
    })

    const reads = await readWslAgentResourceContents({
      distro: 'Ubuntu',
      paths: ['/home/me/SKILL.md']
    })

    expect(reads.get('/home/me/SKILL.md')).toMatchObject({
      availability: 'available',
      contentHash: createHash('sha256').update(content).digest('hex'),
      modifiedAt: 1_787_623_200_000,
      content
    })
    expect(runWslProcessMock).toHaveBeenCalledWith(
      expect.objectContaining({
        distro: 'Ubuntu',
        loginPath: 'none',
        shell: 'bash',
        args: ['/home/me/SKILL.md']
      })
    )
    expect(buildWslAgentResourceReadScript()).toContain('stat -Lc')
    expect(buildWslAgentResourceReadScript()).toContain('set -o pipefail')
  })

  it('distinguishes missing and invalid resources and rejects a read race', () => {
    const output = response(
      'M',
      '/missing',
      'I',
      '/directory',
      '0|10|date|1',
      'A',
      '/raced',
      '1|10|before|1',
      'eA==',
      '1|10|after|1'
    )

    expect(
      parseWslAgentResourceContentOutput(output, ['/missing', '/directory', '/raced'])
    ).toEqual(
      new Map([
        [
          '/missing',
          { availability: 'missing', contentHash: null, modifiedAt: null, content: null }
        ],
        [
          '/directory',
          { availability: 'invalid', contentHash: null, modifiedAt: 10_000, content: null }
        ],
        [
          '/raced',
          { availability: 'unverifiable', contentHash: null, modifiedAt: null, content: null }
        ]
      ])
    )
  })

  it('rejects unknown paths and incomplete responses', () => {
    expect(() =>
      parseWslAgentResourceContentOutput(response('M', '/other'), ['/expected'])
    ).toThrow('unexpected path')
    expect(() => parseWslAgentResourceContentOutput('', ['/expected'])).toThrow(
      'incomplete response'
    )
  })
})
