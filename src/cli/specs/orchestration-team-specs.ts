import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_TEAM_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'team-list'],
    summary: 'List saved Agent Teams available to the requesting project session',
    usage: 'orca orchestration team-list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Requires caller identity from ORCA_PANE_KEY or ORCA_TERMINAL_HANDLE; never uses the focused terminal or cwd.'
    ]
  },
  {
    path: ['orchestration', 'team-resolve'],
    summary: 'Resolve an explicit saved-team request without starting work',
    usage: 'orca orchestration team-resolve --input <text> [--team-id <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'input', 'team-id']
  },
  {
    path: ['orchestration', 'team-start'],
    summary: 'Start the saved Agent Team in the requesting project session',
    usage:
      'orca orchestration team-start --input <text> [--team-id <id>] --request-key <id> [--retry-request <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'input', 'team-id', 'request-key', 'retry-request'],
    notes: [
      'Reuse the same request-key and exact input when retrying the same user request. A new user request needs a new key.',
      'Ambiguous, missing, and unavailable teams never start work. Return the candidates to the user.',
      'A returned run confirms launch, not QA completion. Read team-show for actual member results.',
      'If an error supplies --retry-request, preserve that ID as well as the original request-key.'
    ]
  },
  {
    path: ['orchestration', 'team-runs'],
    summary: 'List saved-team runs in the requesting project session',
    usage: 'orca orchestration team-runs [--json]',
    allowedFlags: [...GLOBAL_FLAGS]
  },
  {
    path: ['orchestration', 'team-show'],
    summary: 'Read a saved-team run and actual member results in this session',
    usage: 'orca orchestration team-show --id <run_id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id']
  },
  {
    path: ['orchestration', 'team-stop'],
    summary: 'Stop a saved Agent Team run and request its member sessions to stop',
    usage: 'orca orchestration team-stop --id <run_id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id'],
    notes: [
      'A remote or disconnected member may remain unverifiable; that does not prove it exited.'
    ]
  }
]
