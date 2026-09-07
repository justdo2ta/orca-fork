import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ConversationSession } from '../../shared/conversation-types'

export type ConversationRecord = {
  session: ConversationSession
  createKey: string
  createFingerprint: string
  titleEdited?: boolean
  resolvedCwd?: string
  resolvedExecutionHostId?: string
  turns: Record<string, string>
}

export class ConversationRepository {
  constructor(private readonly directory: string) {}

  async list(): Promise<ConversationRecord[]> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const names = await readdir(this.directory)
    const records: ConversationRecord[] = []
    for (const name of names) {
      if (/^[a-f0-9-]{36}\.json$/.test(name)) {
        const record = JSON.parse(await readFile(join(this.directory, name), 'utf8'))
        if (!record.session || !record.turns || typeof record.createKey !== 'string') {
          throw new Error('Invalid saved conversation')
        }
        records.push(record)
      }
    }
    return records
  }

  async save(record: ConversationRecord): Promise<void> {
    if (!/^[a-f0-9-]{36}$/.test(record.session.id)) {
      throw new Error('Invalid conversation ID')
    }
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const destination = join(this.directory, `${record.session.id}.json`)
    const temporary = join(this.directory, `${record.session.id}.${randomUUID()}.tmp`)
    await writeFile(temporary, JSON.stringify(record), { mode: 0o600 })
    await rename(temporary, destination)
  }

  async delete(id: string): Promise<void> {
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      throw new Error('Invalid conversation ID')
    }
    try {
      await unlink(join(this.directory, `${id}.json`))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }
}
