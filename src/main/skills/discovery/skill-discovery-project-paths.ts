import type { Repo } from '../../../shared/repository/repo-types'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../shared/execution-host/execution-host'

export function collectSkillDiscoveryProjectPaths(args: {
  cwd: string
  repos?: readonly Repo[]
  projectPaths?: readonly string[]
  includeCwd?: boolean
}): Set<string> {
  const projectPaths = new Set<string>(args.projectPaths)
  for (const repo of args.repos ?? []) {
    // Why: runtime-owned repos can have no legacy connectionId while their
    // paths are meaningful only on a remote host.
    if (getRepoExecutionHostId(repo) !== LOCAL_EXECUTION_HOST_ID) {
      continue
    }
    projectPaths.add(repo.path)
  }
  if (args.includeCwd !== false) {
    projectPaths.add(args.cwd)
  }
  return projectPaths
}
