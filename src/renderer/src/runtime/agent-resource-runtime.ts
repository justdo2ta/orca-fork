import type { DirEntry } from '../../../shared/file-listing/directory-entry'
import { createNonSecureContextUuid } from '../../../shared/identifiers/non-secure-context-uuid'
import { joinPath } from '@/lib/path'
import { normalizeRelativePath } from '../../../shared/file-access/cross-platform-path'
import {
  collectAgentResourceFiles,
  type AgentResourceCollection
} from '@/components/settings/agent-resource-files'
import { cancelRuntimeFileList, listRuntimeFiles } from './files/search/runtime-file-search-client'
import { readRuntimeDirectory } from './files/reads/runtime-directory-read'
import type { RuntimeFileOperationArgs } from './files/runtime-file-client-types'

const HIDDEN_RESOURCE_ROOTS = new Set(['.idea', '.vscode'])
const HIDDEN_SCAN_SKIP = new Set(['.git', 'cache', 'dist', 'node_modules', 'out'])
const HIDDEN_SCAN_MAX_DEPTH = 6
const HIDDEN_SCAN_MAX_DIRECTORIES = 100
const HIDDEN_SCAN_MAX_FILES = 300

function isSafeDirectoryEntryName(name: string): boolean {
  return (
    name.length > 0 && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\')
  )
}

async function listHiddenResourceFiles(
  context: RuntimeFileOperationArgs,
  rootPath: string,
  signal: AbortSignal
): Promise<string[]> {
  let rootEntries: DirEntry[]
  try {
    rootEntries = await readRuntimeDirectory(context, rootPath)
  } catch {
    return []
  }
  const paths: string[] = []
  let visitedDirectories = 0

  const visit = async (relativeDir: string, depth: number): Promise<void> => {
    if (
      signal.aborted ||
      depth > HIDDEN_SCAN_MAX_DEPTH ||
      visitedDirectories >= HIDDEN_SCAN_MAX_DIRECTORIES ||
      paths.length >= HIDDEN_SCAN_MAX_FILES
    ) {
      return
    }
    visitedDirectories += 1
    let entries: DirEntry[]
    try {
      entries = await readRuntimeDirectory(context, joinPath(rootPath, relativeDir))
    } catch {
      return
    }
    for (const entry of entries) {
      if (signal.aborted || paths.length >= HIDDEN_SCAN_MAX_FILES) {
        return
      }
      if (!isSafeDirectoryEntryName(entry.name)) {
        continue
      }
      const relativePath = normalizeRelativePath(`${relativeDir}/${entry.name}`, rootPath)
      if (entry.isDirectory) {
        if (!entry.isSymlink && !HIDDEN_SCAN_SKIP.has(entry.name.toLowerCase())) {
          await visit(relativePath, depth + 1)
        }
      } else if (!entry.isSymlink) {
        paths.push(relativePath)
      }
    }
  }

  for (const entry of rootEntries) {
    if (
      signal.aborted ||
      paths.length >= HIDDEN_SCAN_MAX_FILES ||
      !entry.isDirectory ||
      entry.isSymlink ||
      !isSafeDirectoryEntryName(entry.name) ||
      !HIDDEN_RESOURCE_ROOTS.has(entry.name.toLowerCase())
    ) {
      continue
    }
    await visit(entry.name, 1)
  }
  return paths
}

export async function listAgentResourceFiles(
  context: RuntimeFileOperationArgs,
  rootPath: string,
  signal: AbortSignal,
  excludePaths: readonly string[] = []
): Promise<AgentResourceCollection> {
  const requestToken = createNonSecureContextUuid()
  const cancel = (): void => cancelRuntimeFileList(context, requestToken)
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const [listed, hidden] = await Promise.all([
      listRuntimeFiles(context, {
        rootPath,
        requestToken,
        signal,
        ...(excludePaths.length > 0 ? { excludePaths: [...excludePaths] } : {})
      }),
      listHiddenResourceFiles(context, rootPath, signal)
    ])
    if (signal.aborted) {
      throw new DOMException('The resource scan was aborted.', 'AbortError')
    }
    return collectAgentResourceFiles([...listed, ...hidden])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
