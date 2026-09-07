import { randomUUID } from 'node:crypto'
import { posix, win32 } from 'node:path'
import { getSshFilesystemProvider } from '../providers/ssh-filesystem-dispatch'

export async function createSshConversationDirectory(connectionId: string): Promise<string> {
  const filesystem = getSshFilesystemProvider(connectionId)
  if (!filesystem?.getTempDir) {
    throw new Error('The SSH host does not support isolated conversation directories.')
  }
  const temporaryRoot = await filesystem.getTempDir()
  const paths = /^[a-z]:[\\/]|^\\\\/i.test(temporaryRoot) ? win32 : posix
  const root = await filesystem.realpath(temporaryRoot)
  const directory = paths.join(root, `orca-conversation-${randomUUID()}`)
  await filesystem.createDirNoClobber(directory)
  const resolved = await filesystem.realpath(directory)
  if (resolved !== directory || (await filesystem.stat(directory)).type !== 'directory') {
    throw new Error('The SSH conversation directory could not be verified.')
  }
  return directory
}

export async function removeSshConversationDirectory(
  connectionId: string,
  directory: string
): Promise<void> {
  const filesystem = getSshFilesystemProvider(connectionId)
  if (!filesystem) {
    return
  }
  try {
    // 확인된 종료 후 이번 실행이 만든 임시 폴더만 정리한다.
    await filesystem.deletePath(directory, true)
  } catch {
    // 연결이 끊기면 호스트의 임시 폴더 정리에 맡긴다.
  }
}
