import type {
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope
} from '../../shared/orchestration-playbook-types'
import {
  ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY,
  ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD,
  OrchestrationResourcePreflightRelayResultSchema
} from '../../shared/orchestration-resource-relay-contract'
import type { IPtyProvider } from '../providers/pty-provider-contract'

export class SshResourcePreflightCapabilityError extends Error {
  constructor() {
    super('SSH relay does not support orchestration resource preflight.')
    this.name = 'SshResourcePreflightCapabilityError'
  }
}

export async function buildSshOrchestrationResourceInventory(args: {
  provider: IPtyProvider
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
  executionHostId: `ssh:${string}`
  projects: readonly { projectId: string; rootPath: string }[]
  runProjectId?: string
  signal?: AbortSignal
}) {
  const request = args.provider.requestHostRpc
  if (!request) {
    throw new SshResourcePreflightCapabilityError()
  }
  const status = (await request.call(
    args.provider,
    'relay.status',
    {},
    {
      timeoutMs: 15_000,
      signal: args.signal
    }
  )) as { capabilities?: unknown }
  if (
    !Array.isArray(status.capabilities) ||
    !status.capabilities.includes(ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_CAPABILITY)
  ) {
    throw new SshResourcePreflightCapabilityError()
  }
  return OrchestrationResourcePreflightRelayResultSchema.parse(
    await request.call(
      args.provider,
      ORCHESTRATION_RESOURCE_PREFLIGHT_RELAY_METHOD,
      {
        policy: args.policy,
        scope: args.scope,
        executionHostId: args.executionHostId,
        projects: args.projects,
        ...(args.runProjectId ? { runProjectId: args.runProjectId } : {})
      },
      { timeoutMs: 30_000, signal: args.signal }
    )
  )
}

export function isSshResourcePreflightCapabilityError(
  error: unknown
): error is SshResourcePreflightCapabilityError {
  return error instanceof SshResourcePreflightCapabilityError
}
