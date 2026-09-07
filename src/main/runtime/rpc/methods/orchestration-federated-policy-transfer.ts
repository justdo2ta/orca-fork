import type { OrchestrationRunPolicySnapshot } from '../../../../shared/orchestration-playbook-types'
import { ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY } from '../../../../shared/protocol-version'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { OrchestrationError } from '../../orchestration/orchestration-error'
import { assertRunPolicyAllowsWorker } from '../../orchestration/run-policy-guidance'

export function assertFederatedPolicyTransfer(args: {
  snapshot: OrchestrationRunPolicySnapshot | undefined
  agent: TuiAgent | undefined
  reusesTerminal: boolean
  capabilities: readonly string[] | undefined
  serverName: string
}): void {
  if (!args.snapshot) {
    return
  }
  if (!args.capabilities?.includes(ORCHESTRATION_POLICY_V2_RUNTIME_CAPABILITY)) {
    throw new OrchestrationError(
      'policy_remote_capability_required',
      `Connected server ${args.serverName} cannot receive the Run policy snapshot. Update the worker server before starting policy-bound work.`
    )
  }
  if (args.reusesTerminal) {
    throw new OrchestrationError(
      'policy_worker_identity_required',
      'Policy-bound remote workers must create a terminal with an explicit --agent so the Run home can verify its identity.'
    )
  }
  assertRunPolicyAllowsWorker({ snapshot: args.snapshot, agent: args.agent })
}
