# 저장된 에이전트 팀 호출 시 세션 무한 생성 — 오류 분석

## 1. 결론 요약

- 심각도: **P1** — 세션·provider 토큰·로컬 프로세스를 제한 없이 소비하며 정상 QA 결과를 막는다.
- 가장 유력한 재현 경로: 일반 프로젝트 에이전트가 저장 팀을 시작한 뒤, 팀 엔진이 새로 만든 내부 팀원 세션에 원래 요청 `백엔드 QA팀에게 QA 진행해줘`를 그대로 넣는다. 내부 팀원도 같은 `orchestration` 스킬을 발견해 같은 팀을 다시 시작한다.
- 이는 한 런의 polling 재시도가 아니다. 영속 DB에는 같은 팀·같은 목적이지만 **서로 다른 런, 세션, 요청 키**가 연속 생성된 것으로 기록돼 있다.
- 현재 worktree의 `team-execution-prompt.ts`에는 재호출 금지 문장이 미커밋 상태로 추가돼 있으나, 사고 당시 저장된 16개 실행 프롬프트에는 이 문장이 하나도 없다. 현재 변경은 baseline이 아니며 실제 재귀 차단 검증도 아직 없다.

## 2. 관찰된 증상

### 영속 DB 증거

읽기 전용으로 `/Users/ihanju/Library/Application Support/orca-dev/orchestration.db`의 `orchestration_team_runs_v3`를 확인했다.

- 시간: `2026-09-08T01:46:30.039Z` ~ `2026-09-08T01:55:14.863Z` (KST 10:46:30 ~ 10:55:14)
- 동일 팀 ID: `1628efa8-1041-49d3-ada3-d39060f7dbc2`
- 목적: `백엔드 QA팀에게 QA 진행해줘` 및 띄어쓰기만 다른 동일 의미 문장
- 524.8초 동안 16개 런 생성, 평균 간격 35.0초
- 16개 런의 `session_id`가 모두 다름
- 16개 런의 `request_key`가 모두 다름
- 총 실행 레코드 64개 중 34개에 고유 `terminalHandle`이 있어 실제 터미널 34개가 시작됨
- 16개 런 모두 plan 단계는 완료했지만, summary는 15개 queued, 1개 stopped였다. 실제 QA 완료 대신 새 런이 계속 파생된 형태다.
- 사고 런 16개의 첫 실행 프롬프트 중 현재 미커밋 금지 문장 `이미 저장된 팀 실행에 속한 내부 작업자`를 포함한 것은 0개다.

### 터미널 기록 증거

다음 보존 로그에서 생성된 에이전트가 다시 팀 호출 명령을 실행한 흔적을 확인했다.

- `~/Library/Application Support/orca-dev/terminal-history/...@@A0ISuf-o/output.log`
  - `Ran orca orchestration team-resolve`
  - `Ran orca orchestration team-start`
  - 새 `--request-key 9b6c0a4e-67a1-4b9d-8d54-e14d3d7c7a0f`
- `~/Library/Application Support/orca-dev/terminal-history/...@@sX8hoIC_/output.log`
  - `Ran orca-dev orchestration team-resolve`
  - `Ran orca-dev orchestration team-start`
  - 새 `--request-key 20260908-backend-qa-1b588c5a`

즉, UI가 같은 시작 요청을 반복 전송한 정황보다 **팀 내부 에이전트가 새 요청 키로 다시 팀을 호출한 정황**이 직접 확인된다.

## 3. 예상 재현 조건

아래 조건이 함께 만족되면 재현 가능성이 높다.

1. Settings > Orchestration > Agent Teams에 `백엔드 QA팀` 같은 저장 팀이 있고 현재 프로젝트/세션에서 사용 가능하다.
2. 일반 프로젝트 에이전트 세션이 현재 미커밋 `orchestration` 스킬 설명과 `team-resolve/team-start` CLI를 사용할 수 있다.
3. 사용자가 `백엔드 QA팀에게 QA 진행해줘`처럼 팀 이름으로 명시 호출한다.
4. 최초 에이전트가 스킬 지침에 따라 `orchestration team-start`를 실행한다.
5. 팀 엔진이 만든 plan/work/summary 세션에 같은 원문이 `사용자 요청:`으로 전달된다.
6. 내부 세션이 관리형 Orca 터미널이라 `ORCA_TERMINAL_HANDLE`/pane identity와 같은 스킬을 사용할 수 있다.
7. 내부 세션이 원문을 새 직접 요청으로 해석하고 새 UUID 요청 키로 다시 `team-start`한다.
8. 새 내부 세션은 새 `sessionId`를 가지므로 이 과정이 반복된다.

예상 흐름:

```text
사용자 세션
  -> saved team start (run A)
    -> 팀장 plan 세션 A1
      -> 원문을 다시 saved team start (run B)
        -> 팀장 plan 세션 B1
          -> saved team start (run C)
            -> ...
```

실제 앱은 현재 `stale_bootstrap`/not running 상태여서 새 세션을 추가 생성하는 live 재현은 하지 않았다. 위 조건은 영속 DB와 보존 터미널 로그를 이용해 사후 재현 경로를 구성한 것이다.

## 4. 기대 동작과 실제 동작

| 구분 | 기대 | 실제 |
|---|---|---|
| 최초 명시 호출 | 저장 팀 런 1개 생성 | 런 1개 생성 후 내부 세션이 같은 팀을 재호출 |
| 팀원 프롬프트 | 현재 역할의 plan/work/summary만 수행 | 원문 팀 호출을 새 사용자 의도로 다시 처리 |
| 중복 방지 | 동일 사용자 액션은 하나의 런으로 수렴 | 중첩 호출마다 세션·caller·request key가 달라 새 런 허용 |
| 결과 | 1개의 팀 요약 반환 | plan 위주 런과 queued/failed 작업 및 터미널이 누적 |

## 5. 호출 경로

### 일반 프로젝트 세션의 저장 팀 호출 — 현재 미커밋 경로

1. `skills/orchestration/SKILL.md`와 `skill-guides/orchestration.md`
   - description에 `QA 백엔드 팀에게 QA 진행해줘` 예시를 추가해 자연어 스킬 발견을 유도한다.
   - 내장 가이드는 `team-resolve -> team-start -> team-show`를 지시한다.
2. `src/cli/handlers/orchestration-teams.ts:15-60`
   - 현재 에이전트 터미널의 handle/pane에서 `TeamContext`를 만든다.
   - 내부 팀원 터미널도 독립된 유효 caller context가 된다.
3. `src/cli/handlers/orchestration-teams.ts:82-109`
   - `team-start`가 resolve 후 `agentOrchestration.teamStartV3`를 호출한다.
4. `src/main/runtime/rpc/methods/agent-teams.ts:60-65`
   - caller fingerprint와 함께 `AgentTeamService.start`로 전달한다.
5. `src/main/agent-teams/team-service.ts:66-94`
   - caller와 CLI가 만든 request key를 hash해 중복을 찾고, 없으면 새 런을 저장·시작한다.
6. `src/main/agent-teams/team-execution-service.ts:190-235`
   - 각 execution마다 `createAgentSession`으로 새 background 에이전트 세션을 만든다.
7. `src/main/agent-teams/team-execution-prompt.ts:31-55`
   - 팀원 프롬프트에 `run.objective`를 `사용자 요청:`으로 그대로 삽입한다.
8. 생성된 내부 에이전트가 1번 스킬을 다시 발견하면 2~7번이 반복된다.

### 기존 Native Chat 경로

- `src/renderer/src/components/agent-teams/NativeTeamConversation.tsx:32-69`는 사용자가 composer에서 보내기 전에 팀명을 확인하고 RPC로 직접 시작한다.
- `src/renderer/src/components/agent-teams/useTeamRuns.ts:28-29,66-127`에는 화면 단위 `locked`와 요청 키 재사용이 있다.
- 이 보호는 renderer의 같은 `useTeamRuns` 인스턴스에만 적용된다. 내부 CLI 에이전트가 새 세션에서 실행하는 `team-start`에는 공유되지 않는다.

## 6. 중복 방지가 재귀를 막지 못한 이유

- `AgentTeamService.start`의 키는 `caller + start:<requestKey>` hash다 (`team-service.ts:75-90,255-256`).
- CLI 가이드는 각 “새 사용자 요청”마다 고유 키를 생성하라고 한다. 내부 에이전트는 전달된 원문을 새 요청으로 오인해 새 키를 만든다.
- 각 팀원은 별도 pane이므로 `TeamContext.sessionId`도 달라진다 (`orchestration-teams.ts:42-59`).
- `TeamInvocation`, `TeamRun`, `TeamExecution` 타입에는 부모 team run/execution ID, 호출 origin, recursion depth 같은 구조화된 provenance 필드가 없다 (`src/shared/agent-team-types.ts:77-124,143-147`).
- 따라서 기존 idempotency는 **동일 caller의 동일 요청 재시도**에는 작동하지만, **새 caller 세션이 새 키로 시작하는 재귀**는 정상적인 새 런으로 처리한다.

## 7. baseline과 현재 미커밋 변경 분리

### HEAD baseline (`cd8815090`)

- `team-execution-prompt.ts`의 baseline은 `사용자 요청:\n${run.objective}` 직후 phase 지침을 넣으며 내부 실행 origin이나 팀 재호출 금지 지침이 없다.
- baseline `skills/orchestration/SKILL.md`에는 저장 팀 이름 호출 설명과 `team-*` CLI 흐름이 없다.
- 따라서 HEAD만 놓고 보면 Native Chat의 direct composer routing은 존재하지만, 일반 터미널 에이전트의 저장 팀 자연어 호출 CLI는 아직 없다.

### 현재 worktree 미커밋 변경

- 저장 팀용 CLI handler/spec, 스킬 발견 설명, 번들 가이드를 새로 추가했다.
- 이 변경으로 일반 프로젝트 에이전트가 자연어 팀 호출을 처리할 수 있게 됐지만, 같은 능력이 팀 엔진이 만든 내부 에이전트에도 노출됐다.
- `src/main/agent-teams/team-execution-prompt.ts:49`에 내부 작업자는 팀을 재호출하지 말라는 문장 1줄이 현재 추가돼 있다.
- `team-execution-service.test.ts:139-141`은 생성 프롬프트에 이 문장이 포함되는지만 검사한다.
- 이 미커밋 문구는 사고 DB의 프롬프트에는 없었고, 실제 모델이 `team-start`를 실행하지 않는지 또는 RPC/CLI가 내부 origin을 차단하는지는 검증하지 않는다.

## 8. 의심 파일 및 우선순위

### 1순위 — 재귀 루프의 직접 결합부

- `skills/orchestration/SKILL.md`
- `skill-guides/orchestration.md`
- `src/cli/bundled-skill-guides.ts`
- `src/cli/handlers/orchestration-teams.ts`
- `src/main/agent-teams/team-execution-prompt.ts`
- `src/main/agent-teams/team-execution-service.ts`

자연어 호출 능력, 원문 전파, 내부 세션 생성이 만나는 곳이다.

### 2순위 — 서버 측 provenance/idempotency 경계

- `src/main/agent-teams/team-service.ts`
- `src/main/runtime/rpc/methods/agent-teams.ts`
- `src/shared/agent-team-types.ts`
- `src/main/agent-teams/team-repository.ts`

현재 계약은 부모 런/내부 실행 여부를 표현하지 않고 caller+request key 중복만 차단한다.

### 3순위 — 재현 입구이나 주원인 가능성은 낮음

- `src/renderer/src/components/agent-teams/NativeTeamConversation.tsx`
- `src/renderer/src/components/agent-teams/useTeamRuns.ts`
- `src/renderer/src/components/agent-teams/useTeamComposerSend.ts`

renderer 중복 호출 가설과 달리 DB에는 매번 새로운 session ID가 기록됐고, 보존된 내부 터미널에서 `team-start` 실행이 확인됐다.

## 9. 원인 후보 순위

1. **내부 팀원 에이전트의 저장 팀 재호출 — 매우 높음**
   - DB의 새 세션/새 키 연쇄와 내부 터미널의 실제 `team-start` 명령이 모두 일치한다.
2. **renderer effect/callback이 동일 입력을 반복 시작 — 낮음**
   - `locked`가 있고, 무엇보다 사고 런은 동일 세션 반복이 아니라 16개의 서로 다른 세션이다.
3. **TeamExecutionService polling이 같은 execution을 중복 launch — 매우 낮음**
   - polling 중복이라면 같은 run 안의 execution/operation 문제여야 하지만 실제로는 새 run ID와 새 request key가 계속 만들어졌다.

## 10. 테스트·관측 공백

- 저장 팀이 만든 실제 Codex/Claude 세션에서 `orchestration` 스킬을 다시 발견하는 E2E가 없다.
- 새 CLI 테스트는 RPC payload와 같은 키 재시도만 검증하고, 내부 팀원 provenance 또는 recursion 차단을 다루지 않는다.
- 현재 prompt 문구 테스트는 문자열 포함 assertion뿐이라 행동 수준 회귀 테스트가 아니다.
- 런 간 parent-child 관계가 저장되지 않아 사후에는 시간순·터미널 로그로 연쇄를 복원해야 한다.
- 팀별/세션별 동시 active run 상한, 재귀 깊이 상한, 폭주 회로차단기 관측은 현재 코드에서 확인되지 않았다.

## 11. 다음 수사에 필요한 확인점

- 사고 당시 각 plan 터미널 transcript에서 `team-start` 결과의 실제 run ID를 추출해 바로 다음 DB row와 1:1 연결한다.
- 내부 팀원 세션에 제공된 실제 스킬 catalog와 우선순위를 확인한다.
- prompt 지침만으로 충분한지와 무관하게, CLI/RPC가 내부 team execution origin을 식별할 구조가 있는지 runtime session 생성 경계까지 확인한다.
- 한 번의 명시 사용자 요청이 어떤 경로(Native Chat direct routing 또는 terminal agent skill routing)로 들어왔는지 최초 session transcript에서 확정한다.

## 12. 이번 단계에서 하지 않은 작업

- 소스 수정, 테스트 추가, DB 정리, 세션 삭제/중지, 앱 재시작을 하지 않았다.
- 현재 dirty 변경을 되돌리거나 덮어쓰지 않았다.
- live 재현으로 세션을 더 만들지 않았다.
