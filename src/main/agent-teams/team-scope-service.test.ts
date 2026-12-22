import { describe, expect, it, vi } from 'vitest'
import { createAgentTeamDraft } from '../../shared/agent-team-draft'
import type { TeamBinding } from '../../shared/agent-team-types'
import type { FolderWorkspace } from '../../shared/folder-workspaces/folder-workspace-types'
import { folderWorkspaceToWorktree } from '../../shared/folder-workspaces/folder-workspace-worktree'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { makePaneKey } from '../../shared/workspace-layout/stable-pane-id'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import {
  buildTeamCatalogContext,
  isTeamAvailable,
  resolveTeamContext,
  validateTeamBindings
} from './team-scope-service'

vi.mock('../preflight/agent-detection', () => ({
  detectInstalledAgentsWithShellPathHydration: vi.fn().mockResolvedValue(['codex'])
}))

const FIRST_LEAF = '11111111-1111-4111-8111-111111111111'
const SECOND_LEAF = '22222222-2222-4222-8222-222222222222'

function folder(id: string): FolderWorkspace {
  return {
    id,
    projectGroupId: 'same-group',
    name: `Folder ${id}`,
    folderPath: `/workspace/${id}`,
    linkedTask: null,
    comment: '',
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1,
    createdAt: 1,
    updatedAt: 1
  }
}

function harness() {
  const folders = [folder('first'), folder('second')]
  const context = {
    worktreeId: folderWorkspaceKey('first'),
    sessionId: makePaneKey('tab-1', FIRST_LEAF)
  }
  const mock = {
    listRepos: vi.fn(() => []),
    listFolderWorkspaces: vi.fn(() => folders),
    listTerminals: vi.fn(async () => ({
      terminals: [
        {
          tabId: 'tab-1',
          leafId: FIRST_LEAF,
          worktreeId: context.worktreeId,
          connected: true,
          title: 'QA session',
          worktreePath: '/workspace/first'
        },
        {
          tabId: 'tab-2',
          leafId: SECOND_LEAF,
          worktreeId: folderWorkspaceKey('second'),
          connected: true,
          title: 'Other session',
          worktreePath: '/workspace/second'
        }
      ]
    })),
    showManagedTerminalWorkspace: vi.fn(async () => folderWorkspaceToWorktree(folders[0])),
    resolveTerminalPane: vi.fn(() => ({ worktreeId: context.worktreeId }))
  }
  return { folders, context, mock, runtime: mock as unknown as OrcaRuntimeService }
}

describe('agent team folder workspace scope', () => {
  it('lists real folder workspaces and maps their sessions without a git repo', async () => {
    const h = harness()
    const catalog = await buildTeamCatalogContext(h.runtime)
    expect(catalog.projects).toEqual([
      { projectId: 'folder:first', name: 'Folder first' },
      { projectId: 'folder:second', name: 'Folder second' }
    ])
    expect(catalog.sessions.map((session) => session.projectId)).toEqual([
      'folder:first',
      'folder:second'
    ])
    expect(catalog.sessions[0].sessionId).toBe(h.context.sessionId)
  })

  it('resolves registered folders by stable workspace identity rather than their shared synthetic repo id', async () => {
    const h = harness()
    expect(folderWorkspaceToWorktree(h.folders[0]).repoId).toBe(
      folderWorkspaceToWorktree(h.folders[1]).repoId
    )
    await expect(resolveTeamContext(h.runtime, h.context)).resolves.toEqual({
      ...h.context,
      projectId: 'folder:first'
    })
    expect(h.mock.listRepos).not.toHaveBeenCalled()
    const second = { ...h.context, worktreeId: folderWorkspaceKey('second') }
    h.mock.showManagedTerminalWorkspace.mockResolvedValueOnce(
      folderWorkspaceToWorktree(h.folders[1])
    )
    h.mock.resolveTerminalPane.mockReturnValueOnce({ worktreeId: second.worktreeId })
    await expect(resolveTeamContext(h.runtime, second)).resolves.toEqual({
      ...second,
      projectId: 'folder:second'
    })
  })

  it('validates global, folder-project, and folder-session bindings', async () => {
    const h = harness()
    const bindings: TeamBinding[] = [
      { target: { kind: 'global' }, availability: 'allow' },
      { target: { kind: 'project', projectId: 'folder:first' }, availability: 'allow' },
      { target: { kind: 'session', ...h.context }, availability: 'deny' }
    ]
    const draft = createAgentTeamDraft('Folder QA', '검수', bindings)
    await expect(validateTeamBindings(h.runtime, draft)).resolves.toBeUndefined()
    const context = await resolveTeamContext(h.runtime, h.context)
    expect(isTeamAvailable(draft, context)).toBe(false)
    expect(isTeamAvailable({ ...draft, bindings: [bindings[1]] }, context)).toBe(true)
    expect(
      isTeamAvailable(
        { ...draft, bindings: [bindings[1]] },
        { ...context, projectId: 'folder:second' }
      )
    ).toBe(false)
    expect(isTeamAvailable({ ...draft, bindings: [bindings[0]] }, context)).toBe(true)
  })

  it('rejects deleted folder projects and stale folder contexts', async () => {
    const h = harness()
    const draft = createAgentTeamDraft('Folder QA', '검수', [
      { target: { kind: 'project', projectId: 'folder:missing' }, availability: 'allow' }
    ])
    await expect(validateTeamBindings(h.runtime, draft)).rejects.toMatchObject({
      code: 'team_project_missing'
    })
    h.mock.listFolderWorkspaces.mockReturnValue([])
    await expect(resolveTeamContext(h.runtime, h.context)).rejects.toMatchObject({
      code: 'team_project_missing'
    })
  })

  it('rejects a session from a different folder while permitting settings recommendation context', async () => {
    const h = harness()
    h.mock.resolveTerminalPane.mockReturnValueOnce({ worktreeId: folderWorkspaceKey('second') })
    await expect(resolveTeamContext(h.runtime, h.context)).rejects.toMatchObject({
      code: 'team_session_mismatch'
    })
    await expect(
      resolveTeamContext(h.runtime, { ...h.context, sessionId: 'settings' }, true)
    ).resolves.toEqual({
      ...h.context,
      sessionId: 'settings',
      projectId: 'folder:first'
    })
    expect(h.mock.resolveTerminalPane).toHaveBeenCalledTimes(1)
  })
})
