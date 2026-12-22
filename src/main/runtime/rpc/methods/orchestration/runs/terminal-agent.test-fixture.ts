import { vi } from 'vitest'
import type { TerminalAgent } from '../../../../../../shared/agent-status/identity/terminal-agent'
import type { OrcaRuntimeService } from '../../../../orca-runtime'

/** null은 에이전트가 종료됐거나 확인되지 않은 터미널이다. */
export function mockTerminalAgent(runtime: OrcaRuntimeService, agent: TerminalAgent | null): void {
  vi.spyOn(runtime, 'isTerminalRunningAgent').mockImplementation(async (_handle, options) => {
    if (agent) {
      options?.onObservedAgent?.(agent)
    }
    return agent !== null
  })
}
