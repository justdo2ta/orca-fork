import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import type { TerminalAgent } from '../../../../../../shared/agent-status/identity/terminal-agent'
import type { OrcaRuntimeService } from '../../../../orca-runtime'

/** 터미널에서 지금 실행 중인 에이전트. 실행기가 없는 에이전트는 정책 대상이 아니다. */
export async function observeTerminalAgent(
  runtime: OrcaRuntimeService,
  handle: string
): Promise<TuiAgent | null> {
  let observed: TerminalAgent | null = null
  const running = await runtime.isTerminalRunningAgent(handle, {
    onObservedAgent: (agent) => {
      observed = agent
    }
  })
  return running && observed !== 'dsb' ? observed : null
}
