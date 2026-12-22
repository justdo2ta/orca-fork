const TEAM_INPUT_FLAG_HELP = '--input <text>         Original user request for the saved Agent Team'

const TEAM_ID_FLAG_HELP = '--team-id <id>         Exact saved Agent Team identifier'

export const AGENT_TEAM_FLAG_HELP: Record<string, Record<string, string>> = {
  'orchestration team-resolve': { input: TEAM_INPUT_FLAG_HELP, 'team-id': TEAM_ID_FLAG_HELP },
  'orchestration team-start': {
    input: TEAM_INPUT_FLAG_HELP,
    'team-id': TEAM_ID_FLAG_HELP,
    'request-key': '--request-key <id>     Stable user request key; reuse on retries'
  }
}
