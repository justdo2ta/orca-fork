import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationSession } from '../../shared/conversation-types'
import { ConversationRepository } from './conversation-repository'
import { ConversationService, type ConversationServiceDependencies } from './conversation-service'

let directory: string
let dependencies: ConversationServiceDependencies
let service: ConversationService
let session: ConversationSession

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'orca-session-management-'))
  dependencies = {
    repository: new ConversationRepository(join(directory, 'profile')),
    getProjects: () => [],
    resolveProject: async () => ({ cwd: directory, label: 'Project' }),
    generalCwd: async () => directory,
    getCapabilities: async () => [{ id: 'claude', label: 'Claude', supported: true, models: [] }],
    run: vi.fn(async ({ onText }) => {
      onText('Answer')
    })
  }
  service = new ConversationService(dependencies)
  session = await service.create({
    clientRequestId: 'new-chat',
    agentId: 'claude',
    target: { kind: 'general' },
    options: {}
  })
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(directory, { recursive: true, force: true })
})

async function sendFirstQuestion(): Promise<void> {
  const current = await service.get(session.id)
  await service.send({
    conversationId: session.id,
    clientTurnId: 'first-turn',
    expectedRevision: current.revision,
    text: 'First question'
  })
}

async function waitForCompletion(): Promise<void> {
  await vi.waitFor(async () => {
    expect((await service.get(session.id)).status).not.toBe('working')
  })
  await service.stop(session.id, 'unused')
}

describe('conversation session management', () => {
  it('persists a trimmed manual title across restart and the first send', async () => {
    const renamed = await service.rename(session.id, '  My conversation  ')
    expect(renamed.title).toBe('My conversation')
    expect(renamed.revision).toBe(session.revision + 1)
    service = new ConversationService(dependencies)
    expect((await service.get(session.id)).title).toBe('My conversation')
    await sendFirstQuestion()
    await waitForCompletion()
    const restarted = new ConversationService(dependencies)
    expect((await restarted.get(session.id)).title).toBe('My conversation')
  })

  it.each(['', '   ', 'a'.repeat(81)])(
    'rejects an invalid title %j in the service',
    async (title) => {
      await expect(service.rename(session.id, title)).rejects.toThrow()
      expect(await service.get(session.id)).toEqual(session)
      expect((await dependencies.repository.list())[0].session).toEqual(session)
    }
  )

  it('validates IDs directly in the service', async () => {
    await expect(service.rename('', 'Title')).rejects.toThrow()
    await expect(service.delete('')).rejects.toThrow()
    await expect(dependencies.repository.delete('../outside')).rejects.toThrow('Invalid')
  })

  it('keeps the visible and persisted title unchanged when saving fails', async () => {
    vi.spyOn(dependencies.repository, 'save').mockRejectedValueOnce(new Error('Disk full'))
    await expect(service.rename(session.id, 'Changed')).rejects.toThrow('Disk full')
    expect(await service.get(session.id)).toEqual(session)
    expect((await dependencies.repository.list())[0].session).toEqual(session)
    await sendFirstQuestion()
    await waitForCompletion()
    expect((await service.get(session.id)).title).toBe('First question')
  })

  it('preserves streamed output and a running rename through completion and restart', async () => {
    let finish!: () => void
    let onText!: (text: string) => void
    dependencies.run = vi.fn(async (args) => {
      onText = args.onText
      onText('Partial')
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      onText('Complete answer')
    })
    await sendFirstQuestion()
    await vi.waitFor(() => expect(finish).toBeDefined())
    const save = dependencies.repository.save.bind(dependencies.repository)
    let persist!: () => void
    vi.spyOn(dependencies.repository, 'save').mockImplementationOnce(async (record) => {
      await new Promise<void>((resolve) => {
        persist = resolve
      })
      await save(record)
    })
    const renaming = service.rename(session.id, 'Running title')
    await vi.waitFor(() => expect(persist).toBeDefined())
    onText('Output during save')
    expect((await service.get(session.id)).title).toBe('First question')
    persist()
    const renamed = await renaming
    expect(renamed.title).toBe('Running title')
    expect(renamed.messages.at(-1)?.text).toBe('Output during save')
    finish()
    await waitForCompletion()
    const restarted = new ConversationService(dependencies)
    const completed = await restarted.get(session.id)
    expect(completed.title).toBe('Running title')
    expect(completed.messages.at(-1)?.text).toBe('Complete answer')
    expect(completed.revision).toBeGreaterThan(renamed.revision)
  })

  it('blocks deletion until an aborted runner settles and does not resurrect deleted history', async () => {
    let finish!: () => void
    dependencies.run = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve
      })
    })
    await sendFirstQuestion()
    await vi.waitFor(() => expect(finish).toBeDefined())
    await expect(service.delete(session.id)).rejects.toThrow('working')
    await service.stop(session.id, 'first-turn')
    await expect(service.delete(session.id)).rejects.toThrow('working')
    finish()
    await waitForCompletion()
    await service.delete(session.id)
    vi.mocked(dependencies.run).mock.calls[0][0].onText('Late output')
    expect(await service.list()).toEqual([])
    expect(await new ConversationService(dependencies).list()).toEqual([])
  })

  it('deletes only the saved session, preserves working files, and is idempotent', async () => {
    const workingFile = join(directory, 'project.txt')
    await writeFile(workingFile, 'Keep this project')
    await service.delete(session.id)
    await service.delete(session.id)
    await dependencies.repository.delete(session.id)
    expect(await service.list()).toEqual([])
    await expect(service.get(session.id)).rejects.toThrow('not found')
    expect(await new ConversationService(dependencies).list()).toEqual([])
    expect(await readFile(workingFile, 'utf8')).toBe('Keep this project')
  })

  it('retains a session when durable deletion fails, then permits retry', async () => {
    vi.spyOn(dependencies.repository, 'delete').mockRejectedValueOnce(
      new Error('Permission denied')
    )
    await expect(service.delete(session.id)).rejects.toThrow('Permission denied')
    expect(await service.get(session.id)).toEqual(session)
    expect((await new ConversationService(dependencies).get(session.id)).title).toBe(session.title)
    await service.delete(session.id)
    expect(await service.list()).toEqual([])
  })

  it('serializes rename and deletion without retaining or recreating the record', async () => {
    const renaming = service.rename(session.id, 'Before deletion')
    const deleting = service.delete(session.id)
    expect((await renaming).title).toBe('Before deletion')
    await deleting
    await expect(service.rename(session.id, 'After deletion')).rejects.toThrow('not found')
    expect(await new ConversationService(dependencies).list()).toEqual([])
  })

  it('allows deleting unverifiable history without stopping or asserting execution has exited', async () => {
    const [record] = await dependencies.repository.list()
    record.session.status = 'working'
    await dependencies.repository.save(record)
    service = new ConversationService(dependencies)
    expect((await service.get(session.id)).executionVerdict).toBe('unverifiable')
    await service.delete(session.id)
    expect(await service.list()).toEqual([])
    expect(dependencies.run).not.toHaveBeenCalled()
    expect(await new ConversationService(dependencies).list()).toEqual([])
  })
})
