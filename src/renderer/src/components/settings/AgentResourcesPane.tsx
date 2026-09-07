import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderCog, LoaderCircle, RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import type { ProjectHostSetup } from '../../../../shared/project-types'
import type { Worktree } from '../../../../shared/worktree/types'
import { useAgentResources } from '@/hooks/useAgentResources'
import { useConfirmationDialog } from '@/components/confirmation-dialog-context'
import { getAgentResourceSetupAvailability } from '@/lib/agent-resource-setup-availability'
import { extractIpcErrorMessage } from '@/lib/ipc-error'
import { getNestedWorktreeExcludePaths } from '@/lib/nested-worktree-exclude-paths'
import { useAppStore } from '@/store'
import { getProjectHostSetupProjectionFromState } from '@/store/selectors'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { AgentResourceEditor } from './AgentResourceEditor'
import { AgentResourceFileList } from './AgentResourceFileList'
import { AgentResourceProjectControls } from './AgentResourceProjectControls'
import { getAgentResourceUnavailableReasonLabel } from './agent-resource-availability-label'
import {
  buildSettingsProjectListFromProjection,
  getSettingsProjectHostRepo,
  resolveEffectiveProjectHost
} from './settings-project-list'
import { translate } from '@/i18n/i18n'

type Props = {
  discardSignal: number
  onDirtyChange: (dirty: boolean) => void
}

function resolveSelectedSetup(
  setups: readonly ProjectHostSetup[],
  hostId: ProjectHostSetup['hostId'] | undefined,
  setupId: string | undefined
): ProjectHostSetup | undefined {
  const effectiveHostId = resolveEffectiveProjectHost(setups, hostId)
  return (
    setups.find((setup) => setup.id === setupId && setup.hostId === effectiveHostId) ??
    setups.find((setup) => setup.hostId === effectiveHostId && setup.setupState === 'ready') ??
    setups.find((setup) => setup.hostId === effectiveHostId)
  )
}

function worktreeBelongsToSetup(worktree: Worktree, setup: ProjectHostSetup): boolean {
  if (worktree.projectHostSetupId) {
    return worktree.projectHostSetupId === setup.id
  }
  return !worktree.hostId || worktree.hostId === (setup.executionHostId ?? setup.hostId)
}

export function AgentResourcesPane({ discardSignal, onDirtyChange }: Props): React.JSX.Element {
  const repos = useAppStore((state) => state.repos)
  const projection = useAppStore((state) => getProjectHostSetupProjectionFromState(state))
  const activeRepoId = useAppStore((state) => state.activeRepoId)
  const worktreesByRepo = useAppStore((state) => state.worktreesByRepo)
  const runtimeStatusByEnvironmentId = useAppStore((state) => state.runtimeStatusByEnvironmentId)
  const sshConnectionStates = useAppStore((state) => state.sshConnectionStates)
  const sshStateByEnvironment = useAppStore((state) => state.sshStateByEnvironment)
  const hostSelection = useAppStore((state) => state.settingsProjectHostSelection)
  const setupSelection = useAppStore((state) => state.settingsProjectSetupSelection)
  const setHostSelection = useAppStore((state) => state.setSettingsProjectHostSelection)
  const projects = useMemo(() => buildSettingsProjectListFromProjection(projection), [projection])
  const setupAvailabilityById = useMemo(
    () =>
      new Map(
        projection.setups.map((setup) => [
          setup.id,
          getAgentResourceSetupAvailability(setup, {
            runtimeStatusByEnvironmentId,
            sshConnectionStates,
            sshStateByEnvironment
          })
        ])
      ),
    [projection.setups, runtimeStatusByEnvironmentId, sshConnectionStates, sshStateByEnvironment]
  )
  const preferredProjectId =
    projects.find((project) =>
      project.setups.some((setup) => setup.repoId === activeRepoId && setup.repoId.trim())
    )?.projectId ?? projects[0]?.projectId
  const [selectedProjectId, setSelectedProjectId] = useState(preferredProjectId ?? '')
  const [query, setQuery] = useState('')
  const selectedProject = projects.find((project) => project.projectId === selectedProjectId)
  const selectedSetup = selectedProject
    ? resolveSelectedSetup(
        selectedProject.setups,
        hostSelection[selectedProject.projectId],
        setupSelection[selectedProject.projectId]
      )
    : undefined
  const repo = selectedProject
    ? (getSettingsProjectHostRepo(
        selectedProject,
        repos,
        selectedSetup?.hostId,
        selectedSetup?.id
      ) ?? null)
    : null
  const selectedWorktrees = useMemo(
    () =>
      repo && selectedSetup
        ? (worktreesByRepo[repo.id] ?? []).filter((worktree) =>
            worktreeBelongsToSetup(worktree, selectedSetup)
          )
        : [],
    [repo, selectedSetup, worktreesByRepo]
  )
  const worktreeId = repo
    ? (selectedWorktrees.find((worktree) => worktree.path === repo.path)?.id ??
      `${repo.id}::${repo.path}`)
    : null
  const excludePaths = useMemo(
    () =>
      repo && worktreeId
        ? getNestedWorktreeExcludePaths(worktreeId, repo.path, selectedWorktrees)
        : [],
    [repo, selectedWorktrees, worktreeId]
  )
  const selectedAvailability = selectedSetup
    ? setupAvailabilityById.get(selectedSetup.id)
    : undefined
  const hostAvailable = Boolean(selectedAvailability?.available && repo)
  const controller = useAgentResources(
    repo,
    worktreeId,
    selectedSetup ?? null,
    excludePaths,
    hostAvailable
  )
  const resetEditor = controller.reset
  const confirm = useConfirmationDialog()
  const discardSignalRef = useRef(discardSignal)

  useEffect(() => {
    if (!projects.some((project) => project.projectId === selectedProjectId)) {
      setSelectedProjectId(preferredProjectId ?? '')
    }
  }, [preferredProjectId, projects, selectedProjectId])

  useEffect(() => {
    onDirtyChange(controller.dirty)
  }, [controller.dirty, onDirtyChange])

  useEffect(() => {
    if (discardSignalRef.current !== discardSignal) {
      discardSignalRef.current = discardSignal
      resetEditor()
    }
  }, [discardSignal, resetEditor])

  const confirmDiscard = async (): Promise<boolean> => {
    if (!controller.dirty) {
      return true
    }
    return confirm({
      title: translate(
        'auto.components.settings.AgentResourcesPane.discardTitle',
        'Discard unsaved resource changes?'
      ),
      description: translate(
        'auto.components.settings.AgentResourcesPane.discardDescription',
        'Your edits to this project file have not been saved.'
      ),
      confirmLabel: translate('auto.components.settings.AgentResourcesPane.discard', 'Discard'),
      confirmVariant: 'destructive'
    })
  }

  const filteredFiles = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return normalizedQuery
      ? controller.collection.files.filter((file) =>
          file.path.toLowerCase().includes(normalizedQuery)
        )
      : controller.collection.files
  }, [controller.collection.files, query])

  const save = (): void => {
    void controller
      .save()
      .then(() =>
        toast.success(
          translate('auto.components.settings.AgentResourcesPane.saved', 'Agent resource saved.')
        )
      )
      .catch((error) =>
        toast.error(
          extractIpcErrorMessage(
            error,
            translate(
              'auto.components.settings.AgentResourcesPane.saveFailed',
              'Failed to save the agent resource.'
            )
          )
        )
      )
  }

  const hostStatusMessage = !selectedSetup
    ? translate(
        'auto.components.settings.AgentResourcesPane.noHostStatus',
        'Choose a configured project host.'
      )
    : selectedAvailability && !selectedAvailability.available
      ? getAgentResourceUnavailableReasonLabel(selectedAvailability.reason)
      : !repo
        ? translate(
            'auto.components.settings.AgentResourcesPane.hostUnavailable',
            'Set up this project on a ready host to inspect files.'
          )
        : !controller.routeResolved
          ? translate(
              'auto.components.settings.AgentResourcesPane.routeUnavailable',
              'The selected host ownership could not be resolved safely.'
            )
          : null

  if (projects.length === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground">
        <FolderCog className="size-7" />
        {translate(
          'auto.components.settings.AgentResourcesPane.noProjects',
          'Add a project to inspect its agent instructions, skills, MCP configs, and prompts.'
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <AgentResourceProjectControls
        projects={projects}
        selectedProject={selectedProject}
        selectedProjectId={selectedProjectId}
        selectedSetup={selectedSetup}
        repoPath={repo?.path ?? null}
        setupAvailabilityById={setupAvailabilityById}
        disabled={controller.saving || controller.listing}
        onProjectChange={(projectId) => {
          void confirmDiscard().then((accepted) => {
            if (accepted) {
              setSelectedProjectId(projectId)
            }
          })
        }}
        onSetupChange={(setup) => {
          if (!selectedProject) {
            return
          }
          void confirmDiscard().then((accepted) => {
            if (accepted) {
              setHostSelection(selectedProject.projectId, setup.hostId, setup.id)
            }
          })
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-8"
            placeholder={translate(
              'auto.components.settings.AgentResourcesPane.search',
              'Filter detected files…'
            )}
            aria-label={translate(
              'auto.components.settings.AgentResourcesPane.searchLabel',
              'Filter agent resource files'
            )}
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!controller.routeResolved || controller.listing || controller.saving}
          onClick={() => {
            void confirmDiscard().then((accepted) => {
              if (accepted) {
                void controller.refresh()
              }
            })
          }}
        >
          {controller.listing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
          {translate('auto.components.settings.AgentResourcesPane.refresh', 'Refresh files')}
        </Button>
      </div>

      {hostStatusMessage ? (
        <p
          role="status"
          className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400"
        >
          {hostStatusMessage}
        </p>
      ) : null}
      {controller.error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {controller.error}
        </p>
      ) : null}
      {controller.collection.truncated ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {translate(
            'auto.components.settings.AgentResourcesPane.truncated',
            'Showing the first {{count}} of {{total}} detected files. Narrow the project inventory before editing.',
            { count: controller.collection.files.length, total: controller.collection.total }
          )}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(15rem,0.85fr)_minmax(0,1.65fr)]">
        <aside
          aria-busy={controller.listing}
          className="rounded-lg border border-border/70 bg-background/40 p-3"
        >
          {controller.listing && controller.collection.files.length === 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground"
            >
              <LoaderCircle className="size-4 animate-spin" />
              {translate(
                'auto.components.settings.AgentResourcesPane.scanning',
                'Scanning project files…'
              )}
            </div>
          ) : filteredFiles.length > 0 ? (
            <AgentResourceFileList
              files={filteredFiles}
              selectedPath={controller.selectedPath}
              disabled={controller.saving || controller.listing || !controller.routeResolved}
              onSelect={(path) => {
                void confirmDiscard().then((accepted) => {
                  if (accepted) {
                    void controller.loadFile(path)
                  }
                })
              }}
            />
          ) : (
            <div className="flex min-h-48 items-center justify-center px-4 text-center text-sm text-muted-foreground">
              {hostStatusMessage
                ? hostStatusMessage
                : query.trim()
                  ? translate(
                      'auto.components.settings.AgentResourcesPane.noMatches',
                      'No detected files match this filter.'
                    )
                  : translate(
                      'auto.components.settings.AgentResourcesPane.noResources',
                      'No project AI resources were detected yet.'
                    )}
            </div>
          )}
        </aside>
        <AgentResourceEditor
          controller={controller}
          onSave={save}
          onReset={() => {
            void confirmDiscard().then((accepted) => {
              if (accepted) {
                resetEditor()
              }
            })
          }}
        />
      </div>
    </div>
  )
}
