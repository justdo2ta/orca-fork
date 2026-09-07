import { getRepoExecutionHostId, toSshExecutionHostId } from '../../../../shared/execution-host'
import type {
  EffectiveOrchestrationPlaybookV2,
  OrchestrationPlaybookPolicyV2,
  OrchestrationPlaybookScope
} from '../../../../shared/orchestration-playbook-types'
import { buildOrchestrationResourcePreflight } from '../../../../shared/orchestration-resource-preflight'
import { parseWslUncPath } from '../../../../shared/wsl-paths'
import { toWslAgentResourceExecutionHostId } from '../../../agent-resources/agent-resource-source-registry'
import { buildNativeOrchestrationResourceInventory } from '../../../agent-resources/native-orchestration-resource-inventory'
import {
  buildSshOrchestrationResourceInventory,
  isSshResourcePreflightCapabilityError
} from '../../../agent-resources/ssh-orchestration-resource-inventory'
import { buildWslOrchestrationResourceInventory } from '../../../agent-resources/wsl-orchestration-resource-inventory'
import { buildOrchestrationProjectIdByRepoId } from '../../../agent-resources/orchestration-resource-project-registration'
import { getWslHomeAsync, toLinuxPath } from '../../../wsl'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { OrchestrationError } from '../../orchestration/orchestration-error'

type RunResourcePolicy = {
  policy: OrchestrationPlaybookPolicyV2
  scope: OrchestrationPlaybookScope
}

export async function prepareRunResources(
  runtime: OrcaRuntimeService,
  effective: EffectiveOrchestrationPlaybookV2,
  params: { projectId?: string; from: string },
  signal?: AbortSignal
) {
  const preflight = await inspectRunResources(
    runtime,
    { policy: effective.playbook.policy, scope: effective.scope },
    params,
    signal
  )
  if (!preflight) {
    return undefined
  }
  if (preflight.status !== 'ready') {
    throw new OrchestrationError(
      preflight.status === 'blocked'
        ? 'resource_preflight_blocked'
        : 'resource_preflight_decision_required',
      preflight.status === 'blocked'
        ? 'Run resource preflight found blocking diagnostics.'
        : 'Run resource preflight requires a decision gate.',
      { diagnostics: preflight.diagnostics }
    )
  }
  return {
    preflight,
    expectedPolicyResolution: {
      playbookId: effective.playbook.id,
      playbookRevision: effective.playbook.revision,
      source: effective.source,
      scope: effective.scope
    }
  }
}

export async function inspectRunResources(
  runtime: OrcaRuntimeService,
  resourcePolicy: RunResourcePolicy,
  params: { projectId?: string; from: string; expectedExecutionHostId?: string },
  signal?: AbortSignal
) {
  const bindings = resourcePolicy.policy.workflow.stages.flatMap((stage) => stage.resourceBindings)
  if (bindings.length === 0) {
    return undefined
  }
  if (bindings.some((binding) => binding.selector.executionHost.kind !== 'run-host')) {
    throw new OrchestrationError(
      'resource_preflight_remote_capability_required',
      'Fixed-host resource bindings require host-owned preflight support.'
    )
  }
  const terminalContext = runtime.resolveTerminalContext(params.from)
  const dispatchAuthority = runtime.getOrchestrationDispatchAuthority(params.from)
  const authorityConnectionId =
    dispatchAuthority?.hostScope.kind === 'ssh' ? dispatchAuthority.hostScope.targetId : null
  if (
    terminalContext?.connectionId &&
    authorityConnectionId &&
    terminalContext.connectionId !== authorityConnectionId
  ) {
    throw unverifiablePreflightError()
  }
  const sshConnectionId = authorityConnectionId ?? terminalContext?.connectionId ?? null
  const projectRuntime = runtime.resolveProjectRuntimeForWorktree(terminalContext?.worktreeId)
  if (projectRuntime?.status === 'repair-required') {
    throw unverifiablePreflightError()
  }
  const authorityDistro =
    dispatchAuthority?.hostScope.kind === 'wsl' ? dispatchAuthority.hostScope.distro : null
  const projectDistro =
    projectRuntime?.status === 'resolved' && projectRuntime.runtime.kind === 'wsl'
      ? projectRuntime.runtime.distro
      : null
  if (
    authorityDistro &&
    projectDistro &&
    authorityDistro.toLowerCase() !== projectDistro.toLowerCase()
  ) {
    throw unverifiablePreflightError()
  }
  const distro = sshConnectionId ? null : (authorityDistro ?? projectDistro)
  const executionHostId = sshConnectionId
    ? toSshExecutionHostId(sshConnectionId)
    : distro
      ? toWslAgentResourceExecutionHostId(distro)
      : 'local'
  if (params.expectedExecutionHostId && params.expectedExecutionHostId !== executionHostId) {
    throw unverifiablePreflightError()
  }
  let inventory
  try {
    inventory = sshConnectionId
      ? await buildSshInventory(runtime, resourcePolicy, params.projectId, sshConnectionId, signal)
      : distro
        ? await buildWslInventory(runtime, resourcePolicy, params.projectId, distro, signal)
        : await buildNativeOrchestrationResourceInventory({
            policy: resourcePolicy.policy,
            scope: resourcePolicy.scope,
            executionHostId,
            repos: runtime
              .listRepos()
              .filter((repo) => getRepoExecutionHostId(repo) === 'local' && !repo.connectionId),
            ...(params.projectId ? { runProjectId: params.projectId } : {}),
            providerRootOverrides: await runtime.resolveSkillDiscoveryProviderRoots({
              kind: 'native-host'
            }),
            refresh: true,
            signal
          })
  } catch (error) {
    signal?.throwIfAborted()
    if (isSshResourcePreflightCapabilityError(error)) {
      throw new OrchestrationError(
        'resource_preflight_ssh_capability_required',
        'SSH resource bindings require relay-owned preflight support.'
      )
    }
    throw unverifiablePreflightError()
  }
  return buildOrchestrationResourcePreflight({
    policy: resourcePolicy.policy,
    scope: resourcePolicy.scope,
    ...(params.projectId ? { runProjectId: params.projectId } : {}),
    runExecutionHostId: executionHostId,
    inventory
  })
}

async function buildSshInventory(
  runtime: OrcaRuntimeService,
  resourcePolicy: RunResourcePolicy,
  runProjectId: string | undefined,
  connectionId: string,
  signal?: AbortSignal
) {
  const provider = runtime.getSshProviderForOrchestrationResourcePreflight(connectionId)
  if (!provider) {
    throw new Error('ssh-resource-preflight-provider-unavailable')
  }
  const executionHostId = toSshExecutionHostId(connectionId)
  const repos = runtime.listRepos()
  const projectIdByRepoId = buildOrchestrationProjectIdByRepoId(repos)
  return buildSshOrchestrationResourceInventory({
    provider,
    policy: resourcePolicy.policy,
    scope: resourcePolicy.scope,
    executionHostId,
    projects: repos
      .filter((repo) => getRepoExecutionHostId(repo) === executionHostId)
      .flatMap((repo) => {
        const projectId = projectIdByRepoId.get(repo.id)
        return projectId ? [{ projectId, rootPath: repo.path }] : []
      }),
    ...(runProjectId ? { runProjectId } : {}),
    signal
  })
}

async function buildWslInventory(
  runtime: OrcaRuntimeService,
  resourcePolicy: RunResourcePolicy,
  runProjectId: string | undefined,
  distro: string,
  signal?: AbortSignal
) {
  const homePath = await getWslHomeAsync(distro)
  if (!homePath) {
    throw new Error('wsl-home-unverifiable')
  }
  const repos = runtime.listRepos()
  const projectIdByRepoId = buildOrchestrationProjectIdByRepoId(repos)
  const projects = repos
    .filter((repo) => {
      if (getRepoExecutionHostId(repo) !== 'local' || repo.connectionId) {
        return false
      }
      const resolved = runtime.resolveProjectRuntimeForWorktree(repo.id)
      return (
        resolved?.status === 'resolved' &&
        resolved.runtime.kind === 'wsl' &&
        resolved.runtime.distro.toLowerCase() === distro.toLowerCase()
      )
    })
    .flatMap((repo) => {
      const unc = parseWslUncPath(repo.path)
      if (unc && unc.distro.toLowerCase() !== distro.toLowerCase()) {
        return []
      }
      const projectId = projectIdByRepoId.get(repo.id)
      return projectId ? [{ projectId, rootPath: unc?.linuxPath ?? toLinuxPath(repo.path) }] : []
    })
  return buildWslOrchestrationResourceInventory({
    policy: resourcePolicy.policy,
    scope: resourcePolicy.scope,
    distro,
    homeDir: toLinuxPath(homePath),
    projects,
    ...(runProjectId ? { runProjectId } : {}),
    providerRootOverrides: await runtime.resolveSkillDiscoveryProviderRoots({
      kind: 'wsl',
      distro
    }),
    signal
  })
}

function unverifiablePreflightError(): OrchestrationError {
  return new OrchestrationError(
    'resource_preflight_unverifiable',
    'The execution host could not complete resource preflight.'
  )
}
