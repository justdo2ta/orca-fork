# 에이전트 팀 RPC 설계 제안

설계 초안. 구현·실행 검증 전이다. 기존 Electron RPC `agentOrchestration.playbook*`와 Orchestration Run을 확장하며 별도 REST 서버를 만들지 않는다. 사용자는 팀 생성·저장·호출만 하고 아래 다단계 검사는 UI가 수행한다.

## 계약과 저장 단위

현재 `playbookSaveV2`의 `expectedRevision` 패턴과 `playbookList`/`playbookPreview`를 참고하되, V2 coordinator 고정을 깨는 팀 구조는 **Playbook V3**로 분리한다. 새 capability 제안명은 `orchestration.team-v3.v1`. 아래 RPC명·필드는 모두 신규 제안이다. 기존 V1/V2 의미와 기존 클라이언트가 받는 Run 투영은 그대로 유지한다.

- Team: `id, revision, schemaVersion:3, name, purpose, aliases, members[], steps[], rules, failurePolicy`.
- Member: `memberId, persona:{displayName,title,workStyle,tone,avatarKey}, provider, model:{mode:'accountDefault'} | {mode:'explicit',id}, kind:'main'|'sub', role, instructions, required`. main 정확히 1명. 안정적인 memberId는 이름·제공자 교체에도 유지하고 단계와 후속 질문이 참조한다. 동명 멤버도 허용한다. title은 표시용이며 지휘 관계와 권한은 kind/정책으로 결정한다. 제공자별 main 가능 여부는 실행 어댑터가 보고한다.
- Binding: `id, revision, teamId, target:{kind:'global'|'project'|'session',projectId?,sessionId?}, availability:'allow'|'deny'`. 상속은 해당 범위의 binding 부재로 표현한다. 첫 제공 범위는 명시 호출이며 자동 실행 설정은 후속 계약으로 둔다. 이 속성은 실행 도구 권한이 아니다. 특정 두 세션만 허용할 때 프로젝트 전체 allow를 추가하지 않는다.
- Run snapshot: 팀 내용·revision, 적용 binding revision들, 검증한 실행 대상, origin session, 멤버·단계 구성과 당시 persona/provider/model. 실행 이후 설정 변경·삭제에도 유지하며 과거 발언의 이름·직책을 소급 변경하지 않는다.

프로젝트 id/세션 id는 원래 선택한 runtime namespace 안에서 해석한다. 경로를 프로젝트 식별자로 쓰지 않아 폴더 workspace와 SSH 모두 지원한다. UI의 여러 프로젝트 선택은 개별 binding들로 저장한다.

## 사용자 행동별 RPC

아래 메서드는 `agentOrchestration.` 접두어를 사용한다.

| 사용자 행동 | 메서드 제안 | 주요 입력 → 결과 |
| --- | --- | --- |
| 팀 화면 열기 | `teamListV3` | context → teams, bindings, supportedProviders, mainProviderSupport |
| 목적만 입력해 추천 받기 | `teamRecommendV3` | purpose, context, draft?, lockedPaths[], selectedPaths[], requestId → draft, fieldDiffs, rationale, diagnostics |
| 직접 편집·추천 확인 | `teamValidateV3` | draft, context → normalizedDraft, diagnostics, runnable |
| 저장하고 적용 | `teamSaveV3` | team, expectedRevision, bindingChanges[], expectedBindingRevisions, idempotencyKey → team, bindings, exampleInvocation |
| 기존 팀 적용 위치 변경 | `teamBindV3` | teamId, expectedTeamRevision, changes[], expectedBindingRevisions, idempotencyKey → bindings |
| 대화에서 팀 선택·시험 입력 | `teamInvocationPreviewV3` | sessionId, input, explicitTeamId?, inputSource:'user-composer'|'explicit-command' → resolution, candidates, selectedTeam, plan, diagnostics, previewToken? |
| 이 팀으로 실행 | `teamInvocationStartV3` | previewToken, idempotencyKey → runId, originSessionId, snapshotRevision, status |
| 대화 내 진행 보기 | `teamRunStatusV3` | runId, cursor? → tasks, memberFindings, mainConclusion, lifecycle, executionVerdict, nextCursor |
| 팀원 의견에 추가 질문 | `teamMemberFollowupV3` | runId, memberId, replyToMessageId, input, idempotencyKey → followupId, runId, memberId, status |
| 팀 삭제 | `teamDeleteV3` | teamId, expectedRevision, idempotencyKey → deleted, removedBindingIds |

추천은 초안 생성만 하며 첫 추천부터 가상 이름·직책·업무 관점·말투·기본 avatarKey를 채워 별도 입력 단계를 추가하지 않는다. selectedPaths는 배열 위치 대신 memberId를 기준으로 지정한다. 이름 다시 추천은 `members[memberId].persona.displayName`만, 팀 전체 말투 변경은 각 멤버의 `persona.tone`만 수정한다. 잠근 필드 유지 여부도 응답 적용 전에 확인하며, 역할·규칙과 provider는 선택하지 않으면 보존한다. 설치·인증 정보의 비밀 값은 모델에 보내지 않는다. 기본 추천 모델은 현재 사용 가능한 계정 기본값을 사용하고 사용자는 별도 모델 선택 없이 진행한다. 추천 실패 시 같은 편집 화면의 기본 템플릿으로 계속 만들 수 있다.

`teamSaveV3`는 팀과 최초 binding을 한 트랜잭션으로 저장해 “팀은 저장됐는데 적용 안 됨”을 방지한다. `teamValidateV3`는 안내용이며 save/start가 다시 검증한다. 실행 불가능한 초안은 저장할 수 있지만 `runnable:false`와 해결할 항목을 표시하고 시작은 막는다. 모든 mutation 메서드는 기존 mutation 분류에 등록한다.

## 예시: 백엔드 QA팀 호출

```json
{
  "method": "agentOrchestration.teamInvocationPreviewV3",
  "params": {
    "sessionId": "session_42",
    "input": "백엔드 QA팀에게 현재 API 변경 검수 진행해",
    "explicitTeamId": "team_backend_qa",
    "inputSource": "user-composer"
  }
}
```

응답의 `resolution`은 `matched | ambiguous | no_match | blocked`. matched는 팀명·Claude 메인/두 서브·검토→종합 단계와 token을 반환한다. token은 서버에 저장된 짧은 수명의 preview 레코드를 가리키며 input hash, 호출 세션, 팀 revision, binding revision, 대상 runtime/host를 고정한다. 명시 선택이 확정되면 UI가 start까지 이어서 실행해 일상 호출에 확인창을 반복하지 않는다. 모호할 때만 후보 카드로 선택한다. 자연어 예문·부정문·도구 출력은 자동 실행으로 연결하지 않는다.

start는 token의 요청자/세션 소유권, 최신 적용 범위, 필수 멤버의 실행 호스트 설치·인증·기능 지원을 재검사한다. 적용이 바뀌었으면 `PREVIEW_STALE`로 갱신하며 이전 미리보기로 실행하지 않는다. 팀 메인이 현재 대화 에이전트와 다르면 별도 연결 Run을 만들고 원래 대화에는 결과 카드를 전달한다. PTY에서는 구조화된 CLI/호출 도구로 같은 계약을 사용하며 터미널 입력을 훑어 자동 실행하지 않는다.

## 팀원 발언과 후속 질문

`teamRunStatusV3`의 의견 데이터는 다음처럼 출처를 분리한다. UI 기본 순서는 팀장 결론 → 팀원 의견 요약 → 원문·근거 펼치기다.

- 멤버 원문: `{messageId, runId, memberId, kind:'member-authored', dispatchId, body, evidenceRefs[], createdAt}`. 해당 멤버의 실제 실행 결과만 저장한다.
- 팀장 종합: `{messageId, runId, memberId, kind:'coordinator-summary', sourceMessageIds[], body, disagreements[]}`. 다른 멤버 의견을 요약한 문장은 원문 messageId에 연결하고 그 멤버의 직접 발언으로 표시하지 않는다.

이름·직책은 snapshot의 persona에서 읽고 담당 AI도 함께 표시한다. 페르소나는 업무 관점·말투에만 반영하며 새로운 권한이나 직급에 따른 사실 판정 우선권을 주지 않는다. 실패·미실행 멤버는 상태로만 표시하고 발언·완료 기록을 생성하지 않는다.

`teamMemberFollowupV3`는 원 실행 snapshot의 memberId로 질문을 보낸다. 서버가 요청자/현재 세션의 Run 접근, 최신 팀 적용 범위, replyToMessageId 소속, 실제 멤버 실행 기록, 호스트 지원과 상태를 다시 검증한다. 원문에 답할 때는 해당 원문 작성자, 팀장 종합에 답할 때는 팀장 memberId를 사용한다. 이름으로 라우팅하지 않는다. 당시 역할·페르소나·모델을 유지하며 현재 팀 편집 내용을 몰래 적용하지 않는다. 원 실행을 안전하게 재개할 수 없다면 불가 사유를 반환하고 새 팀 실행을 별도 제안한다. `unverifiable`에서 자동 재실행하거나 다른 팀원에게 넘기지 않는다. 후속 질문도 영속 idempotency 기록과 고유 dispatch identity로 중복 전달을 막는다.

## 오류·중복 실행·원격 경계

오류는 기존 RPC envelope 안에 구조화된 `data:{reason,fieldPath?,retryable,remediation?,effectsApplied}`로 담는다. HTTP 409 같은 새 REST 규칙을 만들지 않는다.

| reason | 동작 |
| --- | --- |
| `REVISION_CONFLICT` | 최신 팀/binding을 다시 읽고 변경점을 보여 준다. 자동 덮어쓰기 금지 |
| `SCOPE_DENIED` / `SESSION_TARGET_MISMATCH` | 서버에서 거절. explicitTeamId로 우회 불가 |
| `FOLLOWUP_TARGET_INVALID` / `FOLLOWUP_UNAVAILABLE` | 원문·멤버 소속 불일치 또는 재개 불가 표시. 임의 멤버 전환 없음 |
| `TRIGGER_AMBIGUOUS` | 후보 선택, 실행 없음 |
| `PROVIDER_UNAVAILABLE` / `MAIN_UNSUPPORTED` | 해당 멤버와 실행 호스트 표시, 임의 모델 교체 없음 |
| `PREVIEW_STALE` | 미리보기 재생성, 바뀐 팀/대상은 확인 가능한 카드로 표시 |
| `CAPABILITY_MISSING` | 해당 호스트에서 새 기능 사용 불가 표시, V2로 조용히 다운그레이드 금지 |
| `EXECUTION_UNVERIFIABLE` | 동일 실행 상태 조회/재연결. 새 Run을 중복 생성하지 않음 |

idempotencyKey는 runtime+요청자+메서드 단위로 요청 hash와 결과를 영속 저장한다. 같은 키·동일 내용은 동일 결과, 같은 키·다른 내용은 충돌이다. start의 Run 생성과 중복 방지 기록은 원자적으로 처리하고 멤버 dispatch도 고유 실행 identity로 중복을 방지한다. 응답 손실 후 같은 키로 복구할 수 있어야 한다.

새 클라이언트는 capability를 확인한 뒤 V3를 호출한다. 원격 실행 대상도 V3 정책 전달과 provider 실행을 지원하는지 별도로 검사한다. V3 내용을 구버전 이벤트에 섞어 기존 해석을 바꾸지 않고, 초기 진행 조회는 capability 뒤의 별도 RPC polling을 사용한다. 향후 새 스트림 opcode가 필요하면 subscribe 협상과 host echo를 반드시 추가한다.

직접 SSH에서 control plane은 기존처럼 클라이언트에 있고 프로세스·인증·도구·아티팩트 판정은 SSH host가 소유한다. peer runtime이면 그 runtime이 control plane을 소유한다. 접속 상실은 executionVerdict `unverifiable`이며 `exited` 근거로 사용하지 않는다. 실제 시작/dispatch 직전에도 scope와 실행 제한을 Service에서 재검사하고 DB 조회·트랜잭션은 Repository에 둔다. 현재 guidance인 경로·작업 지침은 강제 권한처럼 표시하지 않는다.

근거: `src/main/runtime/rpc/methods/orchestration-playbooks.ts`, `src/shared/orchestration-rpc-contract.ts`, `src/shared/protocol-version.ts`, `docs/reference/remote-wire-compatibility.md`, `docs/reference/ssh-execution-boundary.md`.
