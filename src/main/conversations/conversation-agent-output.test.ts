import { describe, expect, it } from 'vitest'
import { ConversationAgentOutput } from './conversation-agent-output'
import { conversationAgentArgs, conversationAgentHelpSupported } from './conversation-agent-command'
import { ConversationCreateSchema, ConversationSendSchema } from '../../shared/conversation-schemas'

describe('conversation provider output', () => {
  it('assembles split Claude deltas and replaces them with the authoritative final result', () => {
    const values: string[] = []
    const output = new ConversationAgentOutput('claude', (text) => values.push(text))
    const event = JSON.stringify({
      type: 'stream_event',
      event: { delta: { type: 'text_delta', text: '안녕' } }
    })
    output.push(event.slice(0, 40))
    output.push(`${event.slice(40)}\n`)
    output.push(JSON.stringify({ type: 'result', is_error: false, result: '안녕하세요' }))
    output.finish()
    expect(values).toEqual(['안녕', '안녕하세요'])
  })

  it('preserves partial output but refuses an uncompleted or failed Codex turn', () => {
    const values: string[] = []
    const output = new ConversationAgentOutput('codex', (text) => values.push(text))
    output.push(
      `${JSON.stringify({
        type: 'item.completed',
        item: { type: 'agent_message', text: 'Partial' }
      })}\n`
    )
    expect(() => output.finish()).toThrow('did not complete')
    output.push(`${JSON.stringify({ type: 'turn.failed' })}\n`)
    expect(() => output.finish()).toThrow('could not complete')
    expect(values).toEqual(['Partial'])
  })

  it('requires success beyond a process exit code and ignores diagnostic records', () => {
    const output = new ConversationAgentOutput('codex', () => {})
    output.push(`startup diagnostic\n${JSON.stringify({ type: 'turn.completed' })}\n`)
    expect(() => output.finish()).toThrow('did not complete')
  })
})

describe('conversation request and launch boundary', () => {
  it('accepts the first revision and rejects caller-supplied commands and paths', () => {
    expect(
      ConversationSendSchema.parse({
        conversationId: 'c',
        clientTurnId: 't',
        expectedRevision: 0,
        text: 'hello'
      }).expectedRevision
    ).toBe(0)
    expect(
      ConversationCreateSchema.safeParse({
        clientRequestId: 'r',
        agentId: 'claude',
        target: { kind: 'general', cwd: '/etc' },
        options: {}
      }).success
    ).toBe(false)
  })

  it('keeps model values in argv and requires explicit safe CLI capability', () => {
    const modelId = 'model; echo secret'
    const args = conversationAgentArgs('claude', { modelId, effortId: 'high' })
    expect(args[args.indexOf('--model') + 1]).toBe(modelId)
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args).toContain('--safe-mode')
    expect(conversationAgentHelpSupported('claude', '--tools --strict-mcp-config')).toBe(false)
    const codex = conversationAgentArgs('codex', {})
    expect(codex).toContain('--ignore-user-config')
    expect(codex).toContain('features.shell_tool=false')
    expect(codex).toContain('tools.view_image=false')
    expect(codex).not.toContain('--dangerously-bypass-approvals-and-sandbox')
  })
})
