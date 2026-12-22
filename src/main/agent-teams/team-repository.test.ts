import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAgentTeamDraft } from '../../shared/agent-team-draft'
import type { AgentTeam, TeamRun } from '../../shared/agent-team-types'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { SCHEMA_VERSION } from '../runtime/orchestration/db/contract-constants'
import { createTeamTablesSql } from '../runtime/orchestration/db/schema/create-team-tables-sql'
import Database from '../sqlite/sync-database'
import { TeamRepository } from './team-repository'

function createRun(team: AgentTeam, id = 'run-a'): TeamRun {
  return {
    id,
    team,
    context: { worktreeId: 'folder-a', sessionId: 'tab:leaf', projectId: 'repo:folder-a' },
    objective: '백엔드 검수',
    status: 'queued',
    executions: [],
    createdAt: '2026-09-07T01:00:00.000Z',
    updatedAt: '2026-09-07T01:00:00.000Z',
    requestKey: id,
    error: null
  }
}

describe('TeamRepository', () => {
  let db: Database.Database
  let repository: TeamRepository

  beforeEach(() => {
    db = new Database(':memory:')
    db.exec(createTeamTablesSql())
    repository = new TeamRepository(db)
  })

  afterEach(() => db.close())

  it('rejects stale saves and keeps the transaction usable after conflict', () => {
    const draft = createAgentTeamDraft('백엔드 QA팀', 'API 검수')
    const original = repository.saveTeam('qa', 0, draft)
    const saved = repository.saveTeam('qa', 1, { ...draft, purpose: 'DB 검수' })

    expect(() => repository.saveTeam('qa', 1, draft)).toThrow(
      expect.objectContaining({ code: 'team_revision_conflict' })
    )
    expect(repository.getTeam('qa')).toEqual(saved)
    expect(saved.createdAt).toBe(original.createdAt)
    expect(repository.saveTeam('qa', 2, draft).revision).toBe(3)
  })

  it('does not recreate missing teams with a stale update revision', () => {
    expect(() => repository.saveTeam('deleted', 2, createAgentTeamDraft('QA팀', '검수'))).toThrow(
      expect.objectContaining({ code: 'team_revision_conflict' })
    )
    expect(repository.listTeams()).toEqual([])
  })

  it('requires the current revision to delete a team', () => {
    const draft = createAgentTeamDraft('QA팀', '검수')
    repository.saveTeam('qa', 0, draft)
    repository.saveTeam('qa', 1, draft)

    expect(() => repository.deleteTeam('qa', 1)).toThrow(
      expect.objectContaining({ code: 'team_revision_conflict' })
    )
    expect(repository.deleteTeam('qa', 2)).toBe(true)
    expect(repository.deleteTeam('qa', 2)).toBe(false)
  })

  it('retains the original persona and actual evidence after team edits and deletion', () => {
    const team = repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수'))
    const run = createRun(team)
    run.executions.push({
      id: 'execution-a',
      memberId: team.members[1]!.memberId,
      phase: 'work',
      status: 'completed',
      terminalHandle: 'terminal-a',
      startedAt: run.createdAt,
      completedAt: run.createdAt,
      output: '중복 요청 검증이 필요합니다.',
      error: null,
      sourceMessageIds: ['message-a'],
      operationId: 'operation-a'
    })
    repository.saveRun(run)
    const edited = structuredClone(team)
    edited.members[1]!.persona.displayName = '새 이름'
    edited.members[1]!.provider = 'claude'
    repository.saveTeam(team.id, 1, edited)
    repository.deleteTeam(team.id, 2)

    expect(repository.getRun(run.id)).toEqual(run)
    expect(repository.getRun(run.id)?.team.members[1]!.persona.displayName).toBe('김도현')
    expect(repository.findRunByRequestKey(run.requestKey)?.executions[0]?.sourceMessageIds).toEqual(
      ['message-a']
    )
  })

  it('prevents a second run from taking an existing request key', () => {
    const team = repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수'))
    const first = createRun(team)
    repository.saveRun(first)

    expect(() => repository.saveRun({ ...first, id: 'duplicate-run' })).toThrow()
    expect(repository.listRuns()).toEqual([first])
  })

  it('filters sessions by both workspace and pane identity', () => {
    const team = repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수'))
    const first = createRun(team)
    const second = createRun(team, 'run-b')
    second.context.worktreeId = 'folder-b'
    repository.saveRun(first)
    repository.saveRun(second)

    expect(repository.listRuns(first.context).map((run) => run.id)).toEqual(['run-a'])
    expect(repository.listRuns(second.context).map((run) => run.id)).toEqual(['run-b'])
    expect(repository.listRuns({ worktreeId: 'folder-a', sessionId: 'other:leaf' })).toEqual([])
  })

  it('finds current pane origins and legacy terminal handle origins across every stored run', () => {
    const team = repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수'))
    const run = createRun(team)
    run.executions.push({
      id: 'execution-a',
      memberId: team.members[0]!.memberId,
      phase: 'plan',
      status: 'running',
      terminalHandle: 'term-legacy',
      executionPaneKey: 'team-tab:11111111-1111-4111-8111-111111111111',
      startedAt: run.createdAt,
      completedAt: null,
      output: null,
      error: null,
      sourceMessageIds: [],
      operationId: 'operation-a'
    })
    repository.saveRun(run)

    expect(
      repository.hasExecutionOrigin(
        'folder-a',
        'team-tab:11111111-1111-4111-8111-111111111111',
        'term-reminted'
      )
    ).toBe(true)
    expect(repository.hasExecutionOrigin('folder-a', 'legacy-tab:legacy-leaf', 'term-legacy')).toBe(
      true
    )
    expect(
      repository.hasExecutionOrigin(
        'folder-b',
        'team-tab:11111111-1111-4111-8111-111111111111',
        'term-legacy'
      )
    ).toBe(false)
    expect(repository.hasExecutionOrigin('folder-a', 'user-tab:user-leaf', 'term-user')).toBe(false)
  })
})

describe('agent team additive schema', () => {
  it('opens a current-version database without team tables and preserves existing tasks', () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-team-schema-'))
    const path = join(directory, 'orchestration.db')
    try {
      const initial = new OrchestrationDb(path)
      const run = initial.createRun({
        objective: '기존 실행',
        coordinatorHandle: 'term_coord',
        coordinatorPaneKey: 'tab_coord:leaf_coord'
      })
      const task = initial.createTask({ runId: run.id, spec: '기존 작업 유지' })
      initial.db.exec('DROP TABLE orchestration_team_runs_v3; DROP TABLE orchestration_teams_v3;')
      initial.close()

      const upgraded = new OrchestrationDb(path)
      try {
        expect(upgraded.db.pragma('user_version', { simple: true })).toBe(SCHEMA_VERSION)
        expect(upgraded.getTask(task.id)?.spec).toBe('기존 작업 유지')
        const repository = new TeamRepository(upgraded.db)
        expect(repository.saveTeam('qa', 0, createAgentTeamDraft('QA팀', '검수')).revision).toBe(1)
        expect(repository.listRuns()).toEqual([])
      } finally {
        upgraded.close()
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
