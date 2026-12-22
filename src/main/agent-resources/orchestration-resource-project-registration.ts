import type { ExecutionHostId } from '../../shared/execution-host/execution-host'
import { projectHostSetupProjectionFromRepos } from '../../shared/project/host-setup/project-host-setup-projection'
import type { Repo } from '../../shared/repository/repo-types'

export function buildOrchestrationProjectIdByRepoId(
  repos: readonly Repo[]
): ReadonlyMap<string, string> {
  return new Map(
    projectHostSetupProjectionFromRepos(repos).setups.map((setup) => [
      setup.repoId,
      setup.projectId
    ])
  )
}

export function findNativeOrchestrationResourcePickerProject(args: {
  repos: readonly Repo[]
  projectId: string
  executionHostId: ExecutionHostId
}): Repo | undefined {
  const setup = projectHostSetupProjectionFromRepos(args.repos).setups.find(
    (candidate) =>
      candidate.projectId === args.projectId && candidate.hostId === args.executionHostId
  )
  return setup ? args.repos.find((repo) => repo.id === setup.repoId) : undefined
}
