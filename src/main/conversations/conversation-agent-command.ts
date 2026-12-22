import type { ConversationOptions } from '../../shared/conversation-types'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'

export function conversationAgentArgs(agent: TuiAgent, options: ConversationOptions): string[] {
  if (agent === 'claude') {
    return [
      '-p',
      '--safe-mode',
      '--tools',
      '',
      '--strict-mcp-config',
      '--mcp-config',
      '{"mcpServers":{}}',
      '--no-session-persistence',
      '--output-format',
      'stream-json',
      '--verbose',
      '--include-partial-messages',
      ...(options.modelId ? ['--model', options.modelId] : []),
      ...(options.effortId ? ['--effort', options.effortId] : [])
    ]
  }
  if (agent === 'codex') {
    return [
      'exec',
      '--ignore-user-config',
      '--ignore-rules',
      '--ephemeral',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '--json',
      '--color',
      'never',
      '-c',
      'approval_policy="never"',
      '-c',
      'features.shell_tool=false',
      '-c',
      'features.multi_agent=false',
      '-c',
      'features.hooks=false',
      '-c',
      'features.skill_search=false',
      '-c',
      'features.tool_suggest=false',
      '-c',
      'features.skip_host_skill_discovery=true',
      '-c',
      'features.apps=false',
      '-c',
      'tools.view_image=false',
      '-c',
      'web_search="disabled"',
      '-c',
      'project_doc_max_bytes=0',
      ...(options.modelId ? ['--model', options.modelId] : []),
      ...(options.effortId
        ? ['-c', `model_reasoning_effort=${JSON.stringify(options.effortId)}`]
        : [])
    ]
  }
  throw new Error('This agent does not support general conversations yet.')
}

export function conversationAgentHelpArgs(agent: TuiAgent): string[] {
  return agent === 'codex' ? ['exec', '--help'] : ['--help']
}

export function conversationAgentHelpSupported(agent: TuiAgent, help: string): boolean {
  if (agent === 'claude') {
    return ['--safe-mode', '--tools', '--strict-mcp-config', '--include-partial-messages'].every(
      (flag) => help.includes(flag)
    )
  }
  return (
    agent === 'codex' &&
    ['--ignore-user-config', '--ignore-rules', '--json'].every((flag) => help.includes(flag))
  )
}
