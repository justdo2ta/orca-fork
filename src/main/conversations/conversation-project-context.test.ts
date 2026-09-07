import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readConversationProjectContext } from './conversation-project-context'

let directory: string
let root: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'orca-question-context-'))
  root = join(directory, 'project')
  await mkdir(root)
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

describe('readConversationProjectContext', () => {
  it('reads folder projects with line citations and excludes secrets, binary files and vendor trees', async () => {
    await writeFile(join(root, 'auth.ts'), 'export function login() {\n  return true\n}\n')
    await writeFile(join(root, '.env'), 'PRIVATE_ENV_VALUE')
    await writeFile(join(root, 'credentials.json'), 'PRIVATE_CREDENTIAL_VALUE')
    await writeFile(join(root, 'settings.json'), 'api_key = "real-secret-value-12345"')
    await writeFile(join(root, 'config.json'), '{"api_key":"PRIVATE_JSON_VALUE"}')
    await writeFile(join(root, 'source.ts'), 'const value = "ghp_PRIVATE_TOKEN_VALUE_123456789"')
    await writeFile(join(root, 'image.txt'), Buffer.from([0, 1, 2]))
    await mkdir(join(root, 'node_modules'))
    await writeFile(join(root, 'node_modules', 'vendor.ts'), 'PRIVATE_VENDOR_VALUE')
    const context = await readConversationProjectContext({ cwd: root, question: 'login auth' })
    expect(context.text).toContain('export function login')
    expect(context.text).not.toMatch(/PRIVATE_|real-secret|image.txt/)
    expect(context.citations).toEqual([{ path: 'auth.ts', startLine: 1, endLine: 4 }])
  })

  it.skipIf(process.platform === 'win32')(
    'does not follow links to other files or directories',
    async () => {
      await writeFile(join(directory, 'outside.ts'), 'OUTSIDE_PRIVATE_CONTENT')
      await symlink(join(directory, 'outside.ts'), join(root, 'linked.ts'))
      await symlink(directory, join(root, 'linked-directory'))
      await writeFile(join(root, 'safe.ts'), 'SAFE_CONTENT')
      const context = await readConversationProjectContext({
        cwd: root,
        question: 'outside linked safe'
      })
      expect(context.text).toContain('SAFE_CONTENT')
      expect(context.text).not.toContain('OUTSIDE_PRIVATE_CONTENT')
      expect(context.citations.map((citation) => citation.path)).toEqual(['safe.ts'])
    }
  )

  it('bounds context and reports partial searches for large projects', async () => {
    for (let index = 0; index < 20; index += 1) {
      await writeFile(
        join(root, `source-${index}.ts`),
        'export const example = true\n'.repeat(3000)
      )
    }
    const context = await readConversationProjectContext({ cwd: root, question: 'example' })
    expect(context.text.length).toBeLessThan(25_000)
    expect(context.citations.length).toBeLessThanOrEqual(8)
    expect(context.truncated).toBe(true)
  })
})
