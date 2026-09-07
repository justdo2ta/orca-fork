import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConversationCreate } from '../../shared/conversation-types'
import { ConversationRepository } from './conversation-repository'
import { ConversationService, type ConversationServiceDependencies } from './conversation-service'

let directory: string
let dependencies: ConversationServiceDependencies
const createArgs: ConversationCreate = {
  clientRequestId: 'new-chat',
  agentId: 'claude',
  target: { kind: 'general' },
  options: { modelId: 'test-model', effortId: 'low' }
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'orca-conversation-'))
  dependencies = {
    repository: new ConversationRepository(join(directory, 'profile')),
    getProjects: () => [],
    resolveProject: async () => ({ cwd: directory, label: 'Project' }),
    generalCwd: async () => directory,
    getCapabilities: async () => [
      {
        id: 'claude',
        label: 'Claude',
        supported: true,
        models: [{ id: 'test-model', label: 'Test', thinkingLevels: [{ id: 'low', label: 'Low' }] }]
      }
    ],
    run: vi.fn(async ({ onText }) => {
      onText('Answer')
    })
  }
})

afterEach(async () => {
  await rm(directory, { recursive: true, force: true })
})

async function waitForCompletion(service: ConversationService, id: string): Promise<void> {
  await vi.waitFor(async () => {
    expect((await service.get(id)).status).not.toBe('working')
  })
  await service.stop(id, 'unused')
}

describe('ConversationService', () => {
  it('persists create deduplication across restart and isolates profiles', async () => {
    const service = new ConversationService(dependencies)
    const [first, duplicate] = await Promise.all([
      service.create(createArgs),
      service.create(createArgs)
    ])
    expect(first.id).toBe(duplicate.id)
    const restarted = new ConversationService(dependencies)
    expect((await restarted.create(createArgs)).id).toBe(first.id)
    await expect(restarted.create({ ...createArgs, options: {} })).rejects.toThrow(
      'different parameters'
    )
    const other = new ConversationService({
      ...dependencies,
      repository: new ConversationRepository(join(directory, 'other'))
    })
    expect(await other.list()).toEqual([])
  })

  it('accepts promptly, deduplicates concurrent sends and rejects competing turns', async () => {
    let finish!: () => void
    dependencies.run = vi.fn(async ({ onText }) => {
      onText('Partial')
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      onText('Full answer')
    })
    const service = new ConversationService(dependencies)
    const session = await service.create(createArgs)
    const args = {
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'Hello'
    }
    const accepted = await Promise.all([service.send(args), service.send(args)])
    expect(accepted[0].status).toBe('working')
    await vi.waitFor(() => expect(dependencies.run).toHaveBeenCalledTimes(1))
    expect((await service.get(session.id)).messages.at(-1)?.text).toBe('Partial')
    await expect(service.send({ ...args, text: 'Changed' })).rejects.toThrow('different text')
    await expect(service.send({ ...args, clientTurnId: 'turn-2' })).rejects.toThrow('busy')
    finish()
    await waitForCompletion(service, session.id)
    const restarted = new ConversationService(dependencies)
    expect((await restarted.send(args)).messages.at(-1)?.text).toBe('Full answer')
    expect(dependencies.run).toHaveBeenCalledTimes(1)
  })

  it('records interruption on restart without rerunning an accepted turn', async () => {
    let finish!: () => void
    dependencies.run = vi.fn(
      async () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const service = new ConversationService(dependencies)
    const session = await service.create(createArgs)
    const args = {
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'Hello'
    }
    await service.send(args)
    await vi.waitFor(() => expect(dependencies.run).toHaveBeenCalledTimes(1))
    const restarted = new ConversationService(dependencies)
    expect((await restarted.get(session.id)).status).toBe('failed')
    expect((await restarted.get(session.id)).executionVerdict).toBe('unverifiable')
    expect((await restarted.send(args)).status).toBe('failed')
    await expect(restarted.send({ ...args, clientTurnId: 'turn-2' })).rejects.toThrow(
      'unverifiable'
    )
    expect(dependencies.run).toHaveBeenCalledTimes(1)
    finish()
    await waitForCompletion(service, session.id)
  })

  it('waits for aborted runner settlement before reporting stopped', async () => {
    let finish!: () => void
    let signal: AbortSignal | undefined
    dependencies.run = vi.fn(async (args) => {
      signal = args.signal
      await new Promise<void>((resolve) => {
        finish = resolve
      })
    })
    const service = new ConversationService(dependencies)
    const session = await service.create(createArgs)
    await service.send({
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'Hello'
    })
    await vi.waitFor(() => expect(signal).toBeDefined())
    await expect(service.stop(session.id, 'wrong')).rejects.toThrow('turn changed')
    expect((await service.stop(session.id, 'turn-1')).status).toBe('working')
    expect(signal?.aborted).toBe(true)
    finish()
    await waitForCompletion(service, session.id)
    expect((await service.get(session.id)).status).toBe('stopped')
  })

  it('validates model and effort and refuses changed project location', async () => {
    const service = new ConversationService(dependencies)
    await expect(service.create({ ...createArgs, options: { modelId: 'bad' } })).rejects.toThrow(
      'model'
    )
    await expect(
      service.create({ ...createArgs, options: { modelId: 'test-model', effortId: 'bad' } })
    ).rejects.toThrow('effort')
    const session = await service.create({
      ...createArgs,
      target: { kind: 'project', projectId: 'p', setupId: 's' }
    })
    dependencies.resolveProject = async () => ({
      cwd: join(directory, 'different'),
      label: 'Project'
    })
    await service.send({
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'Hello'
    })
    await waitForCompletion(service, session.id)
    expect((await service.get(session.id)).error).toContain('location changed')
    expect(dependencies.run).not.toHaveBeenCalled()
  })

  it('uses the execution host context dependency and replays bounded text', async () => {
    dependencies.projectContext = vi.fn(async () => ({
      text: 'remote.ts:1\nremote content',
      citations: [{ path: 'remote.ts', startLine: 1, endLine: 1 }],
      truncated: true
    }))
    const service = new ConversationService(dependencies)
    const session = await service.create({
      ...createArgs,
      target: { kind: 'project', projectId: 'p', setupId: 'ssh' }
    })
    await service.send({
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'First question'
    })
    await waitForCompletion(service, session.id)
    const current = await service.get(session.id)
    await service.send({
      conversationId: session.id,
      clientTurnId: 'turn-2',
      expectedRevision: current.revision,
      text: 'Follow up'
    })
    await waitForCompletion(service, session.id)
    const run = vi.mocked(dependencies.run).mock.calls[1][0]
    expect(run.prompt).toContain('First question')
    expect(run.prompt).toContain('assistant: Answer')
    expect(run.prompt).toContain('remote content')
    expect(run.target).toEqual(session.target)
    expect((await service.get(session.id)).contextTruncated).toBe(true)
  })

  it.each([true, false])(
    'preserves an unverifiable verdict and ignores late output (stop=%s)',
    async (stop) => {
      let fail!: (error: Error) => void
      dependencies.run = vi.fn(
        async () =>
          new Promise<void>((_resolve, reject) => {
            fail = reject
          })
      )
      const service = new ConversationService(dependencies)
      const session = await service.create(createArgs)
      const args = {
        conversationId: session.id,
        clientTurnId: 'turn-1',
        expectedRevision: 0,
        text: 'Hello'
      }
      await service.send(args)
      await vi.waitFor(() => expect(fail).toBeDefined())
      if (stop) {
        await service.stop(session.id, 'turn-1')
      }
      fail(
        Object.assign(new Error('Execution host disconnected; status unverifiable'), {
          code: 'HOST_UNVERIFIABLE'
        })
      )
      await waitForCompletion(service, session.id)
      vi.mocked(dependencies.run).mock.calls[0][0].onText('Late output')
      const current = await service.get(session.id)
      expect(current.status).toBe('failed')
      expect(current.executionVerdict).toBe('unverifiable')
      expect(current.messages.at(-1)?.text).not.toBe('Late output')
      await expect(
        service.send({ ...args, clientTurnId: 'turn-2', expectedRevision: current.revision })
      ).rejects.toThrow('unverifiable')
    }
  )

  it('does not execute or consume a turn key when acceptance persistence fails', async () => {
    const service = new ConversationService(dependencies)
    const session = await service.create(createArgs)
    const save = vi
      .spyOn(dependencies.repository, 'save')
      .mockRejectedValueOnce(new Error('Disk full'))
    const args = {
      conversationId: session.id,
      clientTurnId: '__proto__',
      expectedRevision: 0,
      text: 'Hello'
    }
    await expect(service.send(args)).rejects.toThrow('Disk full')
    expect(dependencies.run).not.toHaveBeenCalled()
    expect((await service.get(session.id)).messages).toEqual([])
    save.mockRestore()
    await service.send(args)
    await waitForCompletion(service, session.id)
    expect((await service.send(args)).messages.length).toBe(2)
    expect(dependencies.run).toHaveBeenCalledTimes(1)
  })

  it('refuses host changes at the same project path across restart', async () => {
    dependencies.resolveProject = async () => ({
      cwd: directory,
      label: 'Project',
      executionHostId: 'ssh:first'
    })
    const service = new ConversationService(dependencies)
    const session = await service.create({
      ...createArgs,
      target: { kind: 'project', projectId: 'p', setupId: 's' }
    })
    dependencies.resolveProject = async () => ({
      cwd: directory,
      label: 'Project',
      executionHostId: 'ssh:second'
    })
    const restarted = new ConversationService(dependencies)
    await restarted.send({
      conversationId: session.id,
      clientTurnId: 'turn-1',
      expectedRevision: 0,
      text: 'Hello'
    })
    await waitForCompletion(restarted, session.id)
    expect((await restarted.get(session.id)).error).toContain('location changed')
    expect(dependencies.run).not.toHaveBeenCalled()
  })
})
