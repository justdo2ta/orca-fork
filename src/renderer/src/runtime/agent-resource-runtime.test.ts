import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DirEntry } from '../../../shared/file-listing/directory-entry'
import type { RuntimeFileOperationArgs } from './files/runtime-file-client-types'

const mocks = vi.hoisted(() => ({
  cancel: vi.fn(),
  list: vi.fn(),
  readDir: vi.fn(),
  uuid: vi.fn(() => 'scan-token')
}))

vi.mock('../../../shared/identifiers/non-secure-context-uuid', () => ({
  createNonSecureContextUuid: mocks.uuid
}))
vi.mock('./files/search/runtime-file-search-client', () => ({
  cancelRuntimeFileList: mocks.cancel,
  listRuntimeFiles: mocks.list
}))
vi.mock('./files/reads/runtime-directory-read', () => ({ readRuntimeDirectory: mocks.readDir }))

import { listAgentResourceFiles } from './agent-resource-runtime'

const context: RuntimeFileOperationArgs = {
  target: { kind: 'local' },
  worktreeId: 'worktree-1',
  worktreePath: '/workspace/project'
}

function entry(name: string, isDirectory = false, isSymlink = false): DirEntry {
  return { name, isDirectory, isSymlink }
}

describe('agent resource runtime inventory', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.list.mockResolvedValue(['AGENTS.md'])
    mocks.readDir.mockImplementation((_context, path: string) => {
      if (path === '/workspace/project') {
        return Promise.resolve([entry('.vscode', true), entry('.idea', true)])
      }
      if (path === '/workspace/project/.vscode') {
        return Promise.resolve([entry('mcp.json')])
      }
      if (path === '/workspace/project/.idea') {
        return Promise.resolve([entry('aiassistant.xml')])
      }
      return Promise.resolve([])
    })
  })

  it('supplements quick-open results with supported hidden editor resources', async () => {
    const result = await listAgentResourceFiles(
      context,
      '/workspace/project',
      new AbortController().signal
    )

    expect(result.files.map((file) => file.path)).toEqual([
      'AGENTS.md',
      '.vscode/mcp.json',
      '.idea/aiassistant.xml'
    ])
  })

  it('passes nested worktree exclusions to the runtime inventory', async () => {
    await listAgentResourceFiles(context, '/workspace/project', new AbortController().signal, [
      '/workspace/project/nested'
    ])

    expect(mocks.list).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ excludePaths: ['/workspace/project/nested'] })
    )
  })

  it('does not traverse symlinks or unsafe remote directory entry names', async () => {
    mocks.readDir.mockResolvedValueOnce([
      entry('.vscode', true),
      entry('../outside', true),
      entry('.idea', true, true)
    ])
    mocks.readDir.mockResolvedValueOnce([
      entry('safe', true),
      entry('../escape', true),
      entry('linked', true, true)
    ])
    mocks.readDir.mockResolvedValueOnce([entry('settings.json')])

    await listAgentResourceFiles(context, '/workspace/project', new AbortController().signal)

    expect(mocks.readDir.mock.calls.map((call) => call[1])).toEqual([
      '/workspace/project',
      '/workspace/project/.vscode',
      '/workspace/project/.vscode/safe'
    ])
  })

  it('cancels the matching local or SSH file-list request when aborted', async () => {
    const controller = new AbortController()
    const pending = new Promise<string[]>((resolve) => {
      controller.signal.addEventListener('abort', () => resolve([]), { once: true })
    })
    mocks.list.mockReturnValue(pending)
    const scan = listAgentResourceFiles(context, '/workspace/project', controller.signal)

    controller.abort()

    await expect(scan).rejects.toMatchObject({ name: 'AbortError' })
    expect(mocks.cancel).toHaveBeenCalledWith(context, 'scan-token')
  })

  it('bounds hidden editor directory traversal independently of file count', async () => {
    mocks.readDir.mockImplementation((_context, path: string) => {
      if (path === '/workspace/project') {
        return Promise.resolve([entry('.vscode', true)])
      }
      return Promise.resolve([
        entry('a', true),
        entry('b', true),
        entry('c', true),
        entry('d', true)
      ])
    })

    await listAgentResourceFiles(context, '/workspace/project', new AbortController().signal)

    expect(mocks.readDir.mock.calls.length).toBe(101)
  })
})
