import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'

type JsonObject = Record<string, unknown>

function object(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' ? (value as JsonObject) : {}
}

export class ConversationAgentOutput {
  private text = ''
  private pending = ''
  private failure: string | null = null
  private completed = false

  constructor(
    private readonly agent: TuiAgent,
    private readonly onText: (text: string) => void
  ) {}

  push(chunk: string): void {
    this.pending += chunk
    if (this.pending.length > 2 * 1024 * 1024) {
      throw new Error('Agent response exceeded the message limit.')
    }
    let newline = this.pending.indexOf('\n')
    while (newline >= 0) {
      this.read(this.pending.slice(0, newline))
      this.pending = this.pending.slice(newline + 1)
      newline = this.pending.indexOf('\n')
    }
  }

  finish(): void {
    if (this.pending.trim()) {
      this.read(this.pending)
    }
    if (this.failure) {
      throw new Error(this.failure)
    }
    if (!this.completed || !this.text.trim()) {
      throw new Error('The agent did not complete a response.')
    }
  }

  private publish(text: string): void {
    if (text.length > 1024 * 1024) {
      throw new Error('Agent response exceeded the size limit.')
    }
    this.text = text
    this.onText(text)
  }

  private read(line: string): void {
    if (!line.trim()) {
      return
    }
    let record: JsonObject
    try {
      record = object(JSON.parse(line))
    } catch {
      return
    }
    if (this.agent === 'claude') {
      const event = object(record.event)
      const delta = object(event.delta)
      if (
        record.type === 'stream_event' &&
        delta.type === 'text_delta' &&
        typeof delta.text === 'string'
      ) {
        this.publish(this.text + delta.text)
      }
      if (record.type === 'result') {
        this.completed = true
        if (record.is_error) {
          this.failure = 'The agent could not complete this question.'
        } else if (typeof record.result === 'string') {
          this.publish(record.result)
        }
      }
      return
    }
    const item = object(record.item)
    if (
      record.type === 'item.completed' &&
      item.type === 'agent_message' &&
      typeof item.text === 'string'
    ) {
      this.publish(this.text ? `${this.text}\n\n${item.text}` : item.text)
    }
    if (record.type === 'turn.completed') {
      this.completed = true
    }
    if (record.type === 'turn.failed' || record.type === 'error') {
      this.failure =
        'The agent could not complete this question. Check its account and model settings.'
    }
  }
}
