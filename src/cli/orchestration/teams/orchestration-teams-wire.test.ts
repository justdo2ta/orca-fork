import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RuntimeClient } from '../../runtime/client'
import { dispatch } from '../../dispatch/dispatch'
import { AGENT_TEAM_CAPABILITY } from '../../../shared/agent-team-types'
import {
  ORCHESTRATION_CONTRACT_RUNTIME_CAPABILITY,
  ORCHESTRATION_CONTRACT_VERSION
} from '../../../shared/orchestration/orchestration-runtime-capabilities'

// Unix 소켓 경로를 사용하는 전송 계약 검증은 Windows에서 제외한다.
describe.skipIf(process.platform === 'win32')('saved-team CLI mutation wire envelope', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('sends the team request through RuntimeClient contract fencing without a dispatch authority token', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-team-wire-'))
    const endpoint = join(directory, 'runtime.sock')
    const sockets = new Set<Socket>()
    const requests: Record<string, unknown>[] = []
    const server = createServer((socket) => {
      sockets.add(socket)
      socket.once('close', () => sockets.delete(socket))
      socket.once('data', (data) => {
        const request = JSON.parse(String(data).trim()) as Record<string, unknown>
        requests.push(request)
        const results: Record<string, unknown> = {
          'status.get': {
            capabilities: [AGENT_TEAM_CAPABILITY, ORCHESTRATION_CONTRACT_RUNTIME_CAPABILITY]
          },
          'terminal.show': {
            terminal: {
              tabId: 'qa-tab',
              leafId: '11111111-1111-4111-8111-111111111111',
              worktreeId: 'folder:qa-project',
              connected: true,
              ptyId: 'qa-pty'
            }
          },
          'agentOrchestration.teamResolveV3': {
            resolution: 'matched',
            team: { id: 'saved-qa' },
            candidates: []
          },
          'agentOrchestration.teamStartV3': { run: { id: 'qa-run' } }
        }
        socket.write(
          `${JSON.stringify({
            id: request.id,
            ok: true,
            result: results[String(request.method)],
            _meta: { runtimeId: 'test-runtime' }
          })}\n`
        )
      })
    })
    await new Promise<void>((resolve) => server.listen(endpoint, resolve))
    writeFileSync(
      join(directory, 'orca-runtime.json'),
      JSON.stringify({
        runtimeId: 'test-runtime',
        pid: process.pid,
        transports: [{ kind: 'unix', endpoint }],
        authToken: 'test-token',
        startedAt: 1
      })
    )
    vi.stubEnv('ORCA_PANE_KEY', '')
    vi.stubEnv('ORCA_TERMINAL_HANDLE', 'caller-terminal')
    vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await dispatch(['orchestration', 'team-start'], {
        client: new RuntimeClient(directory, 1000, null, null),
        flags: new Map([
          ['input', 'QA 백엔드 팀에게 QA 진행해줘'],
          ['request-key', 'user-request'],
          ['retry-request', 'wire-replay']
        ]),
        cwd: '/unrelated',
        json: true
      })
      const mutation = requests.find(
        (request) => request.method === 'agentOrchestration.teamStartV3'
      )
      expect(mutation).toMatchObject({
        orchestrationContractVersion: ORCHESTRATION_CONTRACT_VERSION,
        orchestrationRequestId: 'wire-replay',
        params: {
          requestKey: 'user-request',
          teamId: 'saved-qa',
          context: { worktreeId: 'folder:qa-project' }
        }
      })
      expect(mutation).not.toHaveProperty('orchestrationCapability')
      expect(
        requests.filter((request) => request.method === 'status.get').length
      ).toBeGreaterThanOrEqual(2)
    } finally {
      for (const socket of sockets) {
        socket.destroy()
      }
      await new Promise<void>((resolve) => server.close(() => resolve()))
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
