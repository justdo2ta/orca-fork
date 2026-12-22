#!/usr/bin/env node
const args = process.argv.slice(2)
const write = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)

if (args.includes('--help')) {
  process.stdout.write('--ignore-user-config --ignore-rules --json\n')
} else if (args.includes('app-server')) {
  // Codex 모델 목록은 app-server의 JSON-RPC로 조회된다.
  const results = {
    initialize: {},
    'model/list': {
      data: [
        {
          id: 'conversation-fixture',
          model: 'conversation-fixture',
          displayName: 'Conversation Fixture',
          supportedReasoningEfforts: [
            { reasoningEffort: 'low', description: '' },
            { reasoningEffort: 'high', description: '' }
          ],
          defaultReasoningEffort: 'low',
          isDefault: true
        }
      ],
      nextCursor: null
    }
  }
  require('node:readline')
    .createInterface({ input: process.stdin })
    .on('line', (line) => {
      const { id, method } = JSON.parse(line)
      if (id !== undefined) {
        write({ id, result: results[method] ?? {} })
      }
    })
} else if (args[0] === 'exec') {
  let prompt = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => {
    prompt += chunk
  })
  process.stdin.on('end', () => {
    const modelIndex = args.indexOf('--model')
    const model = modelIndex === -1 ? 'agent-default' : args[modelIndex + 1]
    const effort = args.find((arg) => arg.startsWith('model_reasoning_effort=')) ?? 'default effort'
    const questions = [...prompt.matchAll(/^user: (.+)$/gm)].map((match) => match[1])
    const excerpt = prompt.includes('CONVERSATION_PROJECT_MARKER') ? ' Project marker read.' : ''
    const text = `Fixture answer ${questions.length}: ${questions.at(-1)}. Model ${model}; ${effort}.${excerpt}`
    const complete = () => {
      write({ type: 'item.completed', item: { type: 'agent_message', text } })
      write({ type: 'turn.completed' })
    }
    if (questions.at(-1) === 'Slow response') {
      setTimeout(complete, 2500)
    } else {
      complete()
    }
  })
} else {
  process.exitCode = 1
}
