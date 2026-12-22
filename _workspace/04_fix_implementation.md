# 저장 팀 내부 세션 재귀 실행 — 구현 결과

## 결과

저장 팀 execution의 stable pane identity를 process/prompt 시작 전에 영속화하고, 같은 pane에서 들어오는 `start`/`recommend`를 서버가 `team_recursive_invocation`으로 거부하도록 구현했다.

prompt 재호출 금지 문장은 saved Agent Team 시작·추천에만 한정했다. 일반 subagent 사용 금지는 제거했으며, prompt는 서버 차단의 보조 방어로만 남는다.

## 구현 내용

- `TeamExecution.executionPaneKey?: string`을 추가했다.
- launch 준비 시 tab/leaf UUID를 한 번 생성하고 `executionPaneKey`로 저장한다.
- `running`, `startedAt`, `operationId`, `executionPaneKey`가 `saveRun()`된 뒤에만 `createAgentSession()`을 호출한다.
- preallocated tab/leaf를 `placement`로 전달한다.
- 반환 `terminal.paneKey`가 예약값과 다르거나 absent이면 handle을 수용하지 않고 `unverifiable`로 영속화한다.
- Repository의 단일 `json_each` SQL이 같은 workspace의 `executionPaneKey` 또는 patch 전 `terminalHandle` origin을 찾는다.
- `AgentTeamService.start()`와 `recommend()`가 team resolution, request-key idempotency, run 저장보다 먼저 origin admission을 확인한다.
- origin SQL 실패는 외부 세션으로 간주하지 않고 `team_origin_unverifiable`로 fail-closed 한다.
- Settings recommendation은 pane context가 아니므로 기존 동작을 유지한다.

## 변경 파일

- `src/shared/agent-team-types.ts`
- `src/main/agent-teams/team-execution-session-launch.ts` — 신규, pane 예약과 launch identity 검증
- `src/main/agent-teams/team-execution-service.ts`
- `src/main/agent-teams/team-repository.ts`
- `src/main/agent-teams/team-service.ts`
- `src/main/agent-teams/team-execution-prompt.ts`
- `src/main/agent-teams/team-execution-service.test.ts`
- `src/main/agent-teams/team-repository.test.ts`
- `src/main/agent-teams/team-service.test.ts`

기존 CLI/skill dirty 변경과 다른 사용자 변경은 수정하거나 되돌리지 않았다.

## 테스트

### 통과

- `pnpm exec vitest run --config config/vitest.config.ts src/main/agent-teams`
  - 7 files, 78 tests passed
- `pnpm exec vitest run --config config/vitest.config.ts src/cli/handlers/orchestration-teams.test.ts`
  - 1 file, 15 tests passed
- `pnpm exec vitest run --config config/vitest.config.ts src/cli/handlers/orchestration-teams-wire.test.ts`
  - 1 file, 1 test passed
  - Unix socket 생성이 필요해 승인된 샌드박스 외부 실행으로 확인
- `pnpm run typecheck`
  - 전체 typecheck passed
- 변경 파일 일반 oxlint
  - passed
- 변경 파일 type-aware oxlint `--deny-warnings`
  - passed
- 변경 파일 `oxfmt --check`
  - passed
- `git diff --check`
  - passed

검증한 회귀 조건:

- `createAgentSession()` 진입 시점에 execution origin이 이미 repository에 저장됨
- 반환 placement 불일치가 `unverifiable`이고 handle 미수용
- service 재생성 후에도 stable pane origin 차단
- 다른 team ID와 새 request key를 사용한 재호출 차단
- patch 전 terminal handle 기반 legacy 차단
- origin JSON 조회 실패 시 fail-closed 차단
- folder workspace identity 격리
- 기존 동일-key replay, caller 격리, changed-payload conflict 유지

### 전체 lint의 기존 실패

`pnpm run lint`는 이번 변경 파일이 아닌 `src/renderer/src/components/agent-teams/NativeTeamConversation.tsx:3`의 기존 `import(no-duplicates)` warning에서 `audit:code-quality:native --deny-warnings` 단계가 중단됐다. 해당 파일은 현재 worktree에서 수정 상태가 아니며 범위 밖이라 변경하지 않았다.

`src/cli/handlers/orchestration.test.ts`의 기존 테스트 46개 중 5개도 현재 HEAD 동작과 기대값이 달라 실패한다. 실제 payload는 기존 소스의 `devMode: true`와 optional `run`/`senderPaneKey`를 포함하지만 테스트는 `devMode: false` 및 해당 필드 부재를 기대한다. 이번 재귀 차단 변경 파일과 무관하므로 수정하지 않았다.

모든 pnpm 명령에서 프로젝트 요구 Node 24와 현재 Node `v22.14.0`의 engine warning이 출력됐지만, 위 통과 명령 결과에는 영향을 주지 않았다.

## 미검증 범위

- 실제 Codex/Claude/Grok provider를 시작하는 live 재현
- Electron UI에서 저장 팀을 실제 호출한 rendered 동작
- 현재 지원하지 않는 SSH team worker 실행
- paired client/runtime 혼합 버전 실환경

서버/Repository 행동 테스트가 완료 기준이며, provider가 prompt를 따르는지만으로 완료 판정하지 않았다.

## 후속 강화 분리

이번 1차 구현에는 required RPC field, protocol bump, 새 DB table, rate limit을 넣지 않았다. `orchestrationCompatibilityEvidence`를 이용한 actual caller attestation과 active-run 회로차단기는 별도 후속 범위다.
