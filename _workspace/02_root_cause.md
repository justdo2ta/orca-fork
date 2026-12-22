# 저장 팀 재귀 실행 — 근본 원인 조사

## 1. 판정

근본 원인은 **저장 팀이 만든 내부 에이전트 세션을 일반 사용자 세션과 구분하지 않은 채 동일한 저장 팀 호출 스킬과 `team-start` 권한을 제공한 것**이다.

다음 네 조건이 결합해 재귀가 성립한다.

1. `TeamExecutionService`가 각 팀 실행을 새로운 일반 에이전트 세션으로 시작한다 (`src/main/agent-teams/team-execution-service.ts:190-228`).
2. 실행 프롬프트가 원 요청을 `사용자 요청:`으로 그대로 넣는다 (`src/main/agent-teams/team-execution-prompt.ts:31-55`, 특히 48행).
3. orchestration 스킬은 같은 문장을 저장 팀 직접 호출로 인식하고 새 요청 키로 `team-start`하도록 지시한다 (`skills/orchestration/SKILL.md:3-16`, `skill-guides/orchestration.md:58-81`).
4. RPC/Service 계약에는 이 호출이 팀 내부 실행에서 왔다는 신뢰 가능한 origin/parent/depth가 없고, 서버는 유효한 다른 세션의 새 요청으로 받아들인다 (`src/shared/agent-team-types.ts:77-79,111-124,143-147`; `src/main/runtime/rpc/methods/agent-teams.ts:60-65`).

따라서 이는 renderer 재전송이나 한 런의 polling 중복이 아니라 다음 구조의 **새 런 재귀**다.

```text
사용자 세션 -> run A -> plan 내부 세션 A1
                          -> team-start -> run B -> plan 내부 세션 B1
                                                   -> team-start -> run C -> ...
```

심각도는 **P1**이다. 새 런마다 별도 세션과 provider 작업이 만들어지며, 현재 저장 팀 계층에는 재귀 깊이/동시 active run/폭주 회로차단기가 없다.

## 2. 재귀 연쇄의 직접 증거

### 확정

- 읽기 전용 DB 조회 결과, 같은 팀 ID `1628efa8-1041-49d3-ada3-d39060f7dbc2`로 2026-09-08 01:46:30Z부터 01:55:14Z까지 16개의 새 런이 생성됐다. 각 런은 서로 다른 `id`, `session_id`, 해시된 `request_key`를 가진다.
- 첫 런 `b40fa7d7-...`의 plan execution `terminalHandle`은 `term_9f5239d6-...`이다.
- 그 내부 Codex 세션의 shell snapshot은 다음 값을 함께 기록한다.
  - `ORCA_TERMINAL_HANDLE=term_9f5239d6-...`
  - `ORCA_PANE_KEY=1cc9bb1b-...:e66b89e4-...`
  - 근거: `~/Library/Application Support/orca-dev/codex-accounts/.../home/shell_snapshots/01a07eb2-0568-73f1-9dea-75de96991a3b.1788831991159505000.sh:8739-8742`
- 바로 다음 런 `18ca5627-...`의 `session_id`가 위 `ORCA_PANE_KEY`와 정확히 같다.
- 그 세션의 보존 transcript는 팀 실행 프롬프트를 user message로 받은 뒤 orchestration 가이드를 읽고, `orca-dev orchestration team-start ... --request-key 20260908-backend-qa-8bf1b7aa`를 직접 실행한 것을 기록한다.
  - 근거: `~/Library/Application Support/orca-dev/codex-accounts/.../home/sessions/2026/09/08/rollout-2026-09-08T10-46-31-01a07eb2-0568-73f1-9dea-75de96991a3b.jsonl:1,6,34,51-53`
- 같은 연결이 두 번 더 반복된다.
  - 두 번째 런 plan handle `term_a880f336-...` -> 다음 런 session `34c7d7cf-...:3ae62020-...`
  - 세 번째 런 plan handle `term_734214e6-...` -> 다음 런 session `cc798a8b-...:4c82df06-...`
  - 근거: 해당 두 런의 DB `run_json`과 shell snapshots `01a07eb2-74b6-...sh:8739-8741`, `01a07eb3-0830-...sh:8739-8741`

이 일치로 **부모 런의 plan 세션이 자식 런의 caller session이 됐다**는 점은 추정이 아니라 확정이다.

### 배제 가능한 후보

- renderer의 같은 callback 반복: 각 런의 `session_id`가 다르고 내부 transcript에 실제 `team-start`가 있으므로 주원인이 아니다.
- `TeamExecutionService.poll()`의 중복 launch: pending map은 같은 `runId`의 동시 advance를 합친다 (`team-execution-service.ts:62-69`). 사고는 같은 런의 execution 중복이 아니라 새 run ID 연쇄다.
- 시작 응답 손실 후 재실행: `launch()`는 handle이 없는 불확실한 시작을 `unverifiable`로 두고 다시 spawn하지 않는다 (`team-execution-service.ts:228-240`).

## 3. 현재 prompt-only guard의 충분성

현재 dirty worktree에는 `team-execution-prompt.ts:49`에 “내부 작업자는 저장 팀을 다시 호출하지 말라”는 한 문장이 추가돼 있다. 사고 DB에 저장된 16개 프롬프트에는 이 문장이 없으므로 **사고 당시 직접 촉발 요인은 guard 부재**다.

그러나 이 문장만으로 수정 완료로 볼 수 없다.

- 모델 행동 지침이지 서버 권한 경계가 아니다. 같은 user message 안에 사용자 입력, 저장 팀 규칙, 개별 지침이 함께 들어가므로 충돌·prompt injection·모델별 해석 차이를 코드가 차단하지 못한다 (`team-execution-prompt.ts:39-55`).
- orchestration 가이드는 “direct user request”만 실행하라고 하지만, 팀 프롬프트 자체가 provider에게 user role로 전달되어 사고 세션은 이를 direct request로 판단했다 (`skill-guides/orchestration.md:60-80,102-105`).
- 현재 테스트는 생성 문자열에 문구가 포함되는지만 확인한다 (`team-execution-service.test.ts:131-141`). 실제 provider가 `team-start`를 호출하지 않는지, 호출하더라도 RPC가 거부하는지는 검증하지 않는다.
- guard는 `orca orchestration team-*`뿐 아니라 일반 subagent도 금지해 정상 팀원 업무 능력까지 바꿀 수 있지만, 그 대가로도 재귀 불변식을 보장하지 않는다.

판정: prompt guard는 즉시 위험을 낮추는 **defense-in-depth**로 유지할 수 있으나, 재귀 방지의 완료 조건은 서버 측 차단이다.

## 4. idempotency가 막지 못한 정확한 이유

두 겹의 idempotency가 모두 “같은 요청 재시도”만 다룬다.

### mutation receipt

- `teamStartV3`는 orchestration mutation으로 분류된다 (`src/shared/orchestration-rpc-contract.ts:18-25,68-81`).
- CLI는 명시적인 `--retry-request`가 없으면 호출마다 새 `orchestrationRequestId`를 만든다 (`src/cli/runtime/client.ts:70-96`; `src/cli/handlers/orchestration-teams.ts:98-104`).
- 따라서 내부 에이전트가 새 명령을 실행할 때마다 mutation ledger에도 새 작업으로 들어간다.

### TeamRun request key

- 실제 저장 키는 `SHA256(caller + NUL + "start:" + input.requestKey)`다 (`team-service.ts:66-90,255-256`).
- `caller`는 로컬에서 terminal/session이 아니라 런타임의 로컬 authenticated fingerprint이며, 원격에서는 paired caller fingerprint다 (`agent-teams.ts:20-26`; `rpc/dispatcher.ts:95-110`).
- `sessionId/worktreeId`는 해시 키가 아니라 기존 키가 발견됐을 때 payload 충돌을 검사하는 항목이다 (`team-service.ts:76-89`).
- 같은 caller와 같은 key의 동시 재시도는 한 런으로 수렴한다는 테스트가 있다 (`team-service.test.ts:134-145`). 다른 caller는 같은 입력 key라도 별도 런을 허용한다 (`team-service.test.ts:147-157`).
- 사고의 내부 에이전트들은 가이드에 따라 각각 새 `--request-key`를 생성했다 (`skill-guides/orchestration.md:71-80`). 따라서 모든 호출이 정상적인 새 키가 되어 DB의 `request_key UNIQUE` 제약 (`create-team-tables-sql.ts:10-21`)도 통과했다.

결론적으로 기존 idempotency를 semantic objective dedup이나 recursion guard로 확장 해석하면 안 된다. 같은 문장을 사용해도 새 key이면 새 사용자 action이라는 현재 계약이다.

## 5. 서버 측 origin 차단 가능성

### 현재 정보로 가능한 최소 차단

가능하다. CLI는 현재 pane/handle을 런타임에서 확인해 `{worktreeId, sessionId}`를 만들고 (`orchestration-teams.ts:15-60`), 서버의 `resolveTerminalPane()`은 그 session에서 현재 authoritative `handle`을 얻을 수 있다 (`orca-runtime.ts:18388-18419`). 각 `TeamExecution`에는 생성 후 `terminalHandle`이 저장된다 (`agent-team-types.ts:88-109`; `team-execution-service.ts:220-234`).

따라서 `AgentTeamService.start()`에서 caller pane의 현재 handle이 저장 팀 execution 소유 handle인지 검사해 일치하면 `team_recursive_invocation`으로 거부하는 것은 구조적으로 가능하다. 이 검사는 team ID나 request key와 무관하게 적용해야 한다. 내부 팀원이 다른 저장 팀을 호출해 우회하는 것도 같은 재귀이기 때문이다.

다만 단순히 기존 `run_json`의 `terminalHandle`을 scan하는 구현은 충분하지 않다.

- repository의 run 목록은 전체 조회도 최근 100개로 제한된다 (`team-repository.ts:90-102`). origin 권한 판정에 이 API를 재사용하면 오래된 live worker를 놓칠 수 있다.
- 실행 상태는 JSON blob에만 있고 terminal origin 전용 index/관계가 없다 (`team-repository.ts:105-120`).
- terminal handle은 라우팅 메타데이터이므로 재연결/재시작 경계의 durable identity로 단독 사용하면 안 된다. 현재 타입에는 parent run/execution, origin, depth가 없다 (`agent-team-types.ts:77-124,143-147`).

### 필수 경계

정확한 차단점은 **팀원 프로세스가 프롬프트를 받기 전에 실행 호스트가 team origin을 등록하는 경계**다.

권장 불변식:

> 현재 실행 호스트가 caller pane을 저장 팀의 내부 execution으로 증명하면 모든 saved-team start/recommend mutation을 거부한다. origin이 불확실한 remote/reconnect 상태에서는 일반 로컬 세션으로 간주하지 않는다.

이를 위해 런타임 소유의 구조화된 origin에 최소 `runId`, `executionId`, `worktreeId`, stable pane identity, terminal handle, process incarnation/create-operation identity를 연결하고, `teamStartV3`가 이를 서버에서 조회해야 한다. client가 보내는 `origin: user` 같은 필드는 신뢰하면 안 된다.

## 6. race와 폭주 방어

### 확정된 race 공백

`launch()`는 execution을 running으로 저장한 뒤 `createAgentSession()`을 await하고, 반환된 후에야 `execution.terminalHandle`을 기록한다 (`team-execution-service.ts:216-234`). 반면 prompt는 agent startup plan에 포함되어 프로세스 시작과 함께 전달된다 (`orca-runtime.ts:27992-28000,28028-28046`).

따라서 “반환된 handle을 run JSON에 저장한 뒤 scan” 방식에는 다음 창이 있다.

```text
process/prompt 시작 -> 내부 agent가 team-start 실행 -> createAgentSession 반환 -> handle 저장
```

이 창을 닫으려면 런타임이 preallocated handle/pane을 정하는 시점 (`orca-runtime.ts:28023-28041`)에 origin을 먼저 등록하거나, origin 등록 완료 전에는 prompt를 전달하지 않아야 한다. in-memory map만 사용하면 앱 재시작 후 live PTY에서 origin을 잃으므로 durable 복구도 필요하다.

### 추가 회로차단기

- `(root invocation, team)` ancestry/depth 제한 또는 내부 origin의 무조건 start 금지
- team/project 단위의 짧은 시간 active-run 상한
- 연속 생성 감지 시 새 run을 거부하고 기존 실행을 `unverifiable`/`stopped` 중 증거에 맞게 유지

`createAgentSession`의 client operation limit 512/global 4096 (`orca-runtime.ts:1614-1615,27913-27926`)은 범용 tombstone 용량 제한이지 팀 재귀 회로차단기가 아니므로 여기에 의존할 수 없다.

## 7. SSH, folder workspace, remote wire

### SSH

- 현재 저장 팀 실행은 caller/workspace가 SSH이면 worker spawn 전에 명시적으로 실패한다 (`team-execution-host.ts:11-27`). 따라서 확인된 사고는 SSH worker 재귀가 아니다.
- 향후 SSH 지원 시 origin 판정과 저장은 **실제 execution host**가 소유해야 한다. 연결 손실은 `exited`가 아니라 `unverifiable`이며, origin을 확인하지 못했다고 로컬 일반 세션으로 fallback하면 중복 실행 위험이 생긴다.
- `agentSessionCreateOperationId`는 SSH relay까지 전달될 수 있지만 (`ssh-pty-spawn-request.ts:37-49`), 현재 team parent/origin 의미를 담거나 `teamStartV3`에서 조회할 수 있는 계약은 아니다.

### folder workspace

- folder workspace는 `parseWorkspaceKey()` 분기로 정상 project identity를 만든다 (`team-scope-service.ts:53-86,132-149`). origin guard는 repo ID나 Git worktree 전제를 두면 안 되고 `{workspace/worktreeId, pane, execution identity}`를 사용해야 한다.

### remote wire

- paired client와 runtime은 독립 업데이트되므로 새 required RPC field는 피해야 한다 (`docs/reference/remote-wire-compatibility.md:1-29`).
- 가장 안전한 경로는 team execution과 `teamStartV3`가 같은 owning runtime 안에서 server-derived origin을 사용해 wire shape를 바꾸지 않는 것이다.
- 진단용 parent/origin을 `TeamRun` 응답에 추가한다면 optional이어야 한다. 새 동작이 client 필드에 의존한다면 새 capability가 필요하다. 기존 `orchestration.team-v3.v1`만 광고하는 구버전 runtime에는 현재 의미를 소급 적용하면 안 된다 (`src/shared/protocol-version.ts:123-135`).

## 8. 확정/추정 구분

| 항목 | 판정 |
|---|---|
| 내부 plan agent가 orchestration skill을 읽고 `team-start` 실행 | **확정** — transcript 명령 기록 |
| 부모 run plan terminal이 바로 다음 run caller session | **확정** — DB handle/session과 shell env 3연쇄 일치 |
| 새 request key가 기존 idempotency를 우회 | **확정** — 코드 계약, DB의 서로 다른 저장 key, transcript |
| renderer 반복 전송이 주원인 | **배제** |
| polling이 같은 execution을 중복 spawn | **배제** |
| 현재 prompt 문구가 모든 provider/공격적 입력에서 재귀를 막음 | **미검증이며 보장 불가** |
| SSH에서 같은 재귀가 현재 발생 | **배제** — 현재 host guard가 spawn 전 차단 |
| handle 저장 후 scan만으로 race 없이 차단 가능 | **배제** — prompt 시작과 handle persist 사이 창 존재 |

## 9. 수정 완료 판정 기준

소스 수정 단계에서는 최소 다음 행동 테스트가 필요하다.

1. 일반 사용자 세션의 첫 `teamStartV3`는 run 1개를 만든다.
2. 그 run에서 생성된 plan/work/summary/followup 세션이 새 request key와 다른 team ID로 호출해도 서버가 거부하고 run 수가 늘지 않는다.
3. 내부 agent가 프로세스 시작 직후 호출하는 race를 재현해도 거부된다.
4. 일반 세션의 동일 key retry는 기존 run을 반환하고, changed payload는 conflict를 유지한다.
5. 서로 다른 정상 사용자 세션의 의도적인 실행은 기존 scope 정책대로 허용된다.
6. folder workspace에서 동일하게 동작한다.
7. SSH/remote 연결 손실은 `unverifiable`로 남고 로컬 fallback이나 중복 spawn이 없다.
8. prompt guard 포함 테스트와 별도로 RPC/Service 수준 차단 테스트가 존재한다.

이번 단계에서는 소스, DB, 세션, 프로세스를 변경하지 않았고 live 재현도 하지 않았다.
