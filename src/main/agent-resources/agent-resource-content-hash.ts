import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'

export const AGENT_RESOURCE_CONTENT_MAX_BYTES = 1024 * 1024

export type AgentResourceContentObservation =
  | { availability: 'available'; contentHash: string; modifiedAt: number }
  | { availability: 'missing'; contentHash: null; modifiedAt: null }
  | { availability: 'unverifiable'; contentHash: null; modifiedAt: null }
  | { availability: 'invalid'; contentHash: null; modifiedAt: number | null }

export type AgentResourceContentRead =
  | ({ content: Buffer } & Extract<AgentResourceContentObservation, { availability: 'available' }>)
  | ({ content: null } & Exclude<AgentResourceContentObservation, { availability: 'available' }>)

export async function observeAgentResourceContent(
  filePath: string,
  signal?: AbortSignal
): Promise<AgentResourceContentObservation> {
  const { content: _content, ...observation } = await readAgentResourceContentForInspection(
    filePath,
    signal
  )
  return observation
}

export async function readAgentResourceContentForInspection(
  filePath: string,
  signal?: AbortSignal
): Promise<AgentResourceContentRead> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    signal?.throwIfAborted()
    try {
      const before = await stat(filePath)
      if (!before.isFile() || before.size > AGENT_RESOURCE_CONTENT_MAX_BYTES) {
        return {
          availability: 'invalid',
          contentHash: null,
          modifiedAt: before.mtimeMs,
          content: null
        }
      }
      const content = await readFile(filePath, { signal })
      if (content.byteLength > AGENT_RESOURCE_CONTENT_MAX_BYTES) {
        return {
          availability: 'invalid',
          contentHash: null,
          modifiedAt: before.mtimeMs,
          content: null
        }
      }
      const after = await stat(filePath)
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) {
        continue
      }
      return {
        availability: 'available',
        contentHash: createHash('sha256').update(content).digest('hex'),
        modifiedAt: after.mtimeMs,
        content
      }
    } catch (error) {
      if (isMissingFileError(error)) {
        return { availability: 'missing', contentHash: null, modifiedAt: null, content: null }
      }
      if (signal?.aborted) {
        signal.throwIfAborted()
      }
      return { availability: 'unverifiable', contentHash: null, modifiedAt: null, content: null }
    }
  }
  return { availability: 'unverifiable', contentHash: null, modifiedAt: null, content: null }
}

function isMissingFileError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}
