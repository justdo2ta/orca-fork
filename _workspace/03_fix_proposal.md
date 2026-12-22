# 저장 팀 내부 세션 재귀 실행 — 수정 제안

## 1. 결론

권장안은 **팀원 프로세스 시작 전에 내부 실행의 stable pane identity를 run JSON에 저장하고, `start`/`recommend` 진입 시 서버가 그 identity를 조회해 거부하는 것**이다.

서버 불변식은 다음과 같다.

> 런타임이 요청 context의 pane을 기존 저장 팀 execution의 내부 pane으로 확인하면, team ID·목적·request key와 무관하게 새 saved-team run을 만들지 않는다.

prompt의 재호출 금지 문장은 보조 방어로 유지하되, 수정 완료 근거로 사용하지 않는다.

## 2. 대안 비교

| 안 | 내용 | 장점 | 한계 | 판정 |
|---|---|---|---|---|
| A. prompt/skill/CLI guard | 내부 프롬프트와 스킬에서 `team-start` 금지 | 변경이 작고 즉시 위험 감소 | 모델 지침이며 prompt injection·provider 차이·raw RPC를 막지 못함 | 보조 방어만 |
| B. run JSON 기반 server origin guard | launch 전 `executionPaneKey`를 저장하고 서버가 전체 run JSON을 단일 SQL로 검사 | race 제거, restart 내구성, 새 required wire/schema 없음 | JSON scan 비용, caller context spoof까지는 보안 경계가 아님 | **1차 권장** |
| C. execution-host authority/전용 origin index | launch token·process incarnation까지 attestation하고 별도 indexed origin store 사용 | 실제 caller 및 향후 SSH/원격 nesting까지 가장 강함 | runtime/RPC/복구 경계 변경이 크고 capability 설계 필요 | 후속 강화 |

## 3. 1차 최소 안전안

### 3.1 launch 전에 origin 예약

`TeamExecution`에 `executionPaneKey?: string`을 선택적으로 추가한다. `launch()` 순서는 다음과 같이 고정한다.

1. 기존 방식대로 `execution.operationId`를 한 번만 생성한다.
2. `executionPaneKey`가 없으면 `tabId`와 `leafId` UUID를 생성해 stable pane key를 만든다.
3. execution을 `running`으로 바꾸고 `operationId`, `executionPaneKey`, `startedAt`을 `saveRun()`으로 영속화한다.
4. 저장 성공 후에만 `createAgentSession()`을 호출하고, `placement: { tabId, leafId }`에 같은 identity를 전달한다.
5. 반환된 terminal의 pane이 예약값과 다르면 성공으로 수용하지 않고 `unverifiable`로 남긴다. 자동 재실행하지 않는다.

핵심 ordering은 `origin persist -> process spawn -> prompt delivery`다. 저장 실패 시 spawn하지 않는다. 시작 결과가 불확실하면 origin 예약을 삭제하지 않는다.

이렇게 하면 현재의 다음 race가 사라진다.

```text
기존: process/prompt -> nested team-start -> terminalHandle 저장
수정: executionPaneKey 저장 -> process/prompt -> nested team-start 거부
```

### 3.2 Repository 조회와 Service 차단

DB 쿼리는 `TeamRepository`에만 둔다. `hasExecutionOrigin(worktreeId, paneKey, terminalHandle)` 같은 메서드가 `orchestration_team_runs_v3` 전체를 `json_each(run_json, '$.executions')`로 검사한다.

- 신규 실행: 같은 `worktree_id`와 `executionPaneKey`가 일치하면 내부 origin이다.
- 패치 전 실행: 저장된 `terminalHandle`이 현재 context에서 서버가 resolve한 handle과 일치하면 내부 origin이다.
- `listRuns()`의 50/100개 제한을 재사용하지 않고 `EXISTS ... LIMIT 1` 단일 SQL을 사용한다.
- JSON 파싱/조회 실패를 “외부 세션”으로 간주하지 않는다. 새 run 시작을 거부하는 fail-closed 오류로 반환한다.

`AgentTeamService.start()`와 `recommend()`는 `resolveTeamContext()`로 실제 workspace/pane 존재를 확인한 뒤 현재 handle을 서버에서 다시 얻어 위 검사를 수행한다. 일치하면 `OrchestrationError('team_recursive_invocation', ...)`를 던지고, run 저장이나 execution 시작은 하지 않는다.

검사는 team ID와 request key 비교보다 앞에 둔다. 내부 실행이 다른 팀이나 새 UUID로 우회할 수 없어야 한다.

### 3.3 prompt guard의 위치

현재 dirty 변경의 “저장 팀을 다시 호출하지 말라”는 문구는 유지한다. 다만 테스트는 문자열 존재만 확인하는 보조 테스트이며, 완료 게이트는 서버 거부 행동 테스트다. 일반 subagent 사용까지 불필요하게 금지하는 문구라면 “saved Agent Team start/recommend 금지”로 범위를 좁힌다.

## 4. restart, workspace, SSH, wire 계약

### durable/restart

`executionPaneKey`는 in-memory map이 아니라 기존 durable `run_json`에 process 시작 전에 기록한다. 런타임 재시작 후에도 같은 stable pane에서의 호출은 차단한다. 패치 전 실행은 `terminalHandle` fallback으로 최대한 차단한다.

handle remint로 패치 전 handle을 더는 연결할 수 없는 경우는 legacy 잔여 위험이다. 배포 전 현재 폭주 run을 명시적으로 중지하고, 후속 강화에서 runtime authority로 backfill한다. 연결 부재만으로 기존 실행을 `exited` 처리하거나 origin을 삭제하지 않는다.

### folder workspace

`worktreeId`는 opaque workspace ID로 취급한다. Git repo ID/path를 역산하지 않으므로 `folder:*` workspace에도 동일하게 적용된다.

### SSH

현재 `assertTeamExecutionHost()`가 SSH worker spawn을 거부하므로 1차 패치에서 SSH 실행을 새로 지원하지 않는다. 원격 pane이 확인 불가하면 로컬 세션으로 fallback하지 않고 `unverifiable`/호출 거부로 남긴다. 향후 SSH 지원 시 origin 등록·판정은 실제 execution host가 소유해야 한다.

### remote wire

`executionPaneKey`는 `TeamExecution`의 optional JSON 필드다. 구 client는 무시하고, 신 client는 구 host에서 absent를 허용한다. 새 required RPC param, stream opcode, capability 의존 동작은 추가하지 않는다. 서버 차단은 owning runtime의 DB와 terminal resolution만 사용한다.

## 5. 기존 idempotency 보존

기존 `caller + start:<requestKey>` hash와 mutation receipt 의미는 수정하지 않는다.

- 정상 외부 caller의 같은 key·같은 payload 재시도는 기존 run을 반환한다.
- 같은 key·다른 payload는 기존 `team_request_conflict`를 유지한다.
- 다른 정상 caller/session의 의도적인 실행도 기존 scope 정책대로 허용한다.
- objective 문자열 dedup, revision 증가, key 재작성으로 recursion을 막지 않는다.

origin guard는 idempotency보다 앞선 별도 admission rule이며, 둘을 합치지 않는다.

## 6. `start` 외 mutation 범위

1차 필수 범위는 새 독립 run을 만드는 `start`와 `recommend`다. 둘 다 `context`가 있어 wire 변경 없이 server-side pane 검사가 가능하다.

- `followup`: 기존 run에 새 execution을 추가하지만 현재 agent CLI 경로에는 노출되지 않는다. caller context가 param에 없어 1차 context guard를 그대로 적용할 수 없다.
- `resume`: 기존 run의 queued execution을 진행할 수 있으나 caller context가 없다.
- `stop`: 새 실행을 만들지 않으므로 recursion 차단 대상이 아니다.

후속 강화에서는 이미 존재하는 optional `orchestrationCompatibilityEvidence`를 `agentOrchestration.*` CLI 호출에도 전달하고, launch token·pane·process incarnation을 서버에서 검증한다. 이 authority가 내부 origin이면 `followup`과 `resume`도 거부한다. evidence가 제공됐지만 검증 불가한 경우는 외부 caller로 강등하지 않고 fail-closed 한다. UI의 evidence 부재와 구 client 호환을 먼저 설계해야 하므로 1차 최소 패치와 분리한다.

## 7. 추가 회로차단기 — 1차 완료 조건과 분리

origin guard와 별개로 다음을 2차 방어로 권장한다.

- `(worktreeId, teamId)`별 짧은 시간 내 run 생성 상한
- `queued`/`running`/`unverifiable` run의 동시 수 상한
- 임계 초과 시 새 run만 거부하고 기존 run 상태나 terminal을 자동 변경하지 않음
- 차단 오류에 team/workspace와 관측 window를 남기되 prompt·token·secret은 기록하지 않음

`unverifiable`은 active 예산에 포함한다. 연결 손실을 `exited`로 간주해 슬롯을 비우면 중복 실행을 다시 허용하기 때문이다. 상한 값은 중앙 정책 상수로 두고 정상 병렬 QA의 오탐을 측정한 뒤 정한다. 이 회로차단기는 폭주 피해를 제한하지만 origin guard를 대체하지 않는다.

## 8. 변경 파일 범위

1차 예상 범위:

- `src/shared/agent-team-types.ts` — optional `executionPaneKey`
- `src/main/agent-teams/team-execution-service.ts` — pre-spawn identity 예약·persist·placement 검증
- `src/main/agent-teams/team-repository.ts` — execution origin `EXISTS` 쿼리
- `src/main/agent-teams/team-service.ts` — `start`/`recommend` admission guard
- 대응 테스트: `team-execution-service.test.ts`, `team-repository.test.ts`, `team-service.test.ts`

후속 authority 강화가 승인될 때만 CLI runtime envelope, RPC handler/authority 테스트를 넓힌다. 1차에 새 DB table, migration, required RPC field, protocol version bump는 넣지 않는다.

## 9. 테스트 계획과 완료 기준

1. 정상 사용자 pane의 첫 `teamStartV3`가 run 1개를 만든다.
2. mock `createAgentSession()` 진입 즉시 같은 pane에서 새 key·다른 team ID로 `start`해도 `team_recursive_invocation`이고 run 수가 늘지 않는다. 이 테스트가 race를 검증한다.
3. plan/work/summary/followup phase에서 생성된 pane 모두 차단된다.
4. 내부 pane의 `recommend`도 차단된다.
5. service를 새로 만들고 같은 DB를 열어도 차단된다. in-memory map에 의존하지 않음을 검증한다.
6. patch 전 `terminalHandle`만 가진 run도 차단된다.
7. folder workspace에서도 같은 결과다.
8. 정상 동일-key retry와 changed-payload conflict의 기존 테스트가 그대로 통과한다.
9. 서로 다른 정상 session의 실행은 허용된다.
10. remote/SSH terminal resolve가 불확실하면 새 run·spawn이 없고 기존 상태를 `exited`로 바꾸지 않는다.
11. prompt 문자열 테스트와 별도로 RPC/Service 행동 테스트가 존재한다.
12. 전체 관련 unit test, typecheck, lint를 통과한다.

실제 provider E2E는 보조 확인이다. provider가 prompt를 따랐다는 사실만으로 완료 판정하지 않는다.

## 10. 회귀 위험

- JSON `EXISTS` scan은 run 수에 비례한다. start 빈도는 낮아 1차에는 수용 가능하지만 측정 후 전용 index table로 승격할 수 있다.
- 잘못 재사용된 pane UUID는 정상 session을 내부 origin으로 오인할 수 있다. UUID를 execution마다 한 번만 만들고 placement 불일치를 `unverifiable`로 처리한다.
- patch 전 실행이 handle remint된 경우 fallback이 놓칠 수 있다. 배포 시 active run 정리와 후속 authority backfill이 필요하다.
- `recommend`의 Settings context는 pane이 아니므로 정상 UI 호출을 차단하지 않도록 별도 분기를 유지해야 한다.
- origin 검사를 idempotency 뒤에 두거나 query 오류를 무시하면 재귀 창이 다시 열린다.

## 11. 이번 단계에서 하지 않는 일

구현, DB 정리, 세션 중지/삭제, 앱 재시작, live 재현은 하지 않는다. 현재 dirty 변경은 사용자 작업으로 보존한다.
