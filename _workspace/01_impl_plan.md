# 페르소나 에이전트 팀 구현 계획

기준: `03_feature_spec.md`, `02_system_design.md`, `02_api_design.md`와 2026-09-07 현재 작업 폴더의 소스. 기존 미커밋 Playbook V1/V2 변경은 보존한다. 이 문서는 계획이며 실행 검증 결과가 아니다.

## 1. 인수 기준

- 이름과 할 일만으로 기본 팀/AI 추천 초안을 만들고, 이름·직책·말투·담당 AI·역할을 수정하여 저장한다.
- 팀장 제공자는 Codex로 고정하지 않는다. 같은 제공자의 다른 멤버도 memberId로 구분한다.
- 전역/프로젝트 여러 개/특정 세션에 팀을 사용할 수 있게 하고, 세션 제외가 상위 범위보다 우선한다.
- 설정 저장 뒤와 일반 세션에서 팀 선택으로 즉시 실행한다. 지원되는 앱 대화에서 명확한 팀 이름 호출도 같은 경로를 사용한다.
- 팀원 실제 출력만 당시 가상 이름과 직책으로 표시하고 팀장 요약은 출처와 구별한다.
- 원 실행의 memberId로 추가 질문하며 설정 변경으로 과거 인물·담당 AI를 바꾸지 않는다.

## 2. 확인한 확장 지점

| 대상 | 현재 소스와 재사용 방법 |
| --- | --- |
| 설정 진입 | `src/renderer/src/components/settings/OrchestrationPane.tsx`가 `OrchestrationPlaybookManager`를 렌더링한다. 새 쉬운 팀 관리 화면을 앞에 추가하고 기존 고급 Playbook 편집은 유지한다. |
| 팀 RPC | `src/renderer/src/runtime/orchestration-playbook-client.ts`의 host capability 검사와 `callRuntimeRpc` 패턴을 새 team client에 적용한다. |
| 실제 에이전트 시작 | `OrcaRuntimeService.createAgentSession` 및 `terminal.createAgentSession`은 `agent:TuiAgent`, `prompt`, `launchPreferences.model`, `worktree`, `presentation:'background'`, `clientOperationId`를 받는다. 기존 대화와 다른 팀장을 별도 연결 세션으로 시작할 수 있다. |
| 시작 중복 방지 | `src/shared/agent-session-host-authority.ts`의 timestamp+UUID operation ID와 host-owned 생성 재생 계약을 사용한다. 팀 요청과 멤버 dispatch operation ID를 Repository에 먼저 영속화한다. |
| 기존 작업자 시작 | `orchestration-workers.ts`는 task→dispatch→background terminal→readiness→prompt 전달을 이미 수행한다. `createExistingWorktreeWorkerTerminal`이 `startupAgent`를 사용하므로 CLI 이름을 shell command로 직접 실행할 필요가 없다. |
| Renderer 시작 보조 | `launch-agent-background-session.ts`가 native/WSL/direct SSH/paired runtime 및 folder workspace를 처리한다. Renderer에서 자체 프로세스 수명 관리기를 새로 만들지 않는다. |
| 입력 전송 | `sendTerminalAgentPrompt`와 native chat의 `sendNativeChatMessage`는 실제 TUI로 검증된 prompt 전달을 수행한다. NativeChat은 독립 LLM API가 아니라 TUI transcript 표현 계층이다. |
| 실제 결과 | `readExactWorkerOutput`은 dispatch/process/session identity를 확인해 provider transcript를 읽는다. terminal fallback 텍스트는 멤버의 확정 원문으로 승격하지 않는다. |
| 일반 세션 버튼 | `TerminalPaneHeaderOverlay.tsx`의 active-pane actions에 팀 버튼을 추가한다. native chat에서는 `NativeChatComposerActions.tsx`와 `NativeChatComposerField.tsx`에 팀 선택 slot/props를 연결한다. |
| 원래 대화 결과 | `NativeChatView.tsx`가 composer와 transcript를 소유하므로 origin pane에 연결된 `AgentTeamRunCard`를 별도로 렌더링할 수 있다. provider transcript에 가짜 사용자/assistant 발언을 삽입하지 않는다. |
| 실제 단발 AI 추천 | `commit-message-plan.ts`가 임의 prompt에 대한 Codex/Claude noninteractive argv를 만들며 `commit-message-text-generation.ts`가 local/remote 실행·환경·오류·timeout을 처리한다. 도메인별 JSON 추천 wrapper로 제한적으로 재사용한다. |

## 3. 구현 분할 및 순서

### A. 공용 계약과 Repository

1. 신규 `src/shared/agent-team-types.ts`에 V3 팀·페르소나·binding·snapshot·member finding·followup 계약과 Zod 검증을 둔다. main은 정확히 1개, memberId는 중복 불가, 이름/직책은 표시용이다.
2. `src/shared/agent-team-policy.ts`에 binding 우선순위, 이름/별칭 호출 해석, 기본 템플릿, persona prompt 구성 같은 순수 함수를 나눈다. 파일 책임이 커지면 invocation/persona로 나눈다.
3. 기존 orchestration DB 마이그레이션과 Repository에 V3 팀/binding/run/member execution 영속화를 추가한다. 팀+적용 범위 저장은 트랜잭션 하나이며 revision CAS와 request hash 기반 중복 방지 기록을 포함한다.
4. V1/V2 테이블·policy schema·기존 Run snapshot 의미는 변경하지 않는다. 변환이 필요하면 명시 승격으로 새 V3를 만든다.

### B. 실제 Service와 RPC

1. 신규 team Service가 목록·검증·저장·범위 해석·실행·후속 질문을 소유하고 RPC는 Zod 입력과 응답만 담당한다.
2. capability `orchestration.team-v3.v1`을 status에 광고하고 새 team RPC와 mutation 분류에 등록한다. 구 호스트에 V2 실행으로 다운그레이드하지 않는다.
3. 시작은 scope 재검사→snapshot+operation identity 저장→기존 host-owned 에이전트 생성→실제 provider session 확인→prompt dispatch 순서다. 응답 손실은 동일 identity를 조회하며 새 실행을 만들지 않는다.
4. 구성상 팀장은 한 명이며 worker 종료 뒤 실제 출력들을 포함한 종합 prompt를 팀장에게 전달한다. 모든 인물의 발언을 팀장 하나가 흉내 내는 구현은 금지한다.
5. 상태 수집은 기존 terminal agent status/liveness 및 exact transcript를 사용한다. Service가 시작/진행/실패/멤버별 원문과 snapshot을 영속화한다. 원격 통신 오류를 완료/실패 종료로 확정하지 않는다.
6. followup은 실제 원문 messageId와 snapshot memberId를 검증하고 현재 적용 범위를 다시 검사한다. 원래 provider session이 살아 있으면 동일 멤버에게 전달하고 안전하게 재개할 수 없으면 상태와 해결 방법을 반환한다.

### C. AI 추천

1. 추천 Service에 실행 환경에서 사용 가능한 제공자 목록, 팀 목적, 기존 초안과 사용자가 잠근 필드만 전달한다. secret/auth 값은 모델 입력에 넣지 않는다.
2. 단발 실행기에서 구조화된 팀 JSON을 생성하고 공용 schema로 검증한다. invalid JSON·미지원 제공자·timeout은 오류로 반환하고 사용자 초안은 보존한다.
3. 현재 단발 CLI registry에 Grok은 없다. 추천 생성 제공자는 기존 지원 Codex/Claude로 한정할 수 있지만 추천 결과의 팀 멤버에는 실제 TUI가 지원하는 Grok을 포함할 수 있다. UI에 특정 추천 모델을 필수 입력으로 추가하지 않는다.
4. 단발 generation의 `TextGenerationOperation` 확장이 필요하면 SSH provider/relay 소비자도 함께 검증한다. 기존 commit/pr 생성 프롬프트를 팀 목적에 재활용하지 말고 새 도메인 함수를 추가한다.
5. 재추천은 초안을 바로 덮어쓰지 않고 변경을 확인하여 적용한다. 이름/말투만 요청한 경우 업무와 provider를 보존한다. 수동 기본 구성은 AI 추천과 명확히 구별한다.

### D. 사용자 화면

1. 목록→이름/목적→추천 구성/직접 구성→적용 대상→저장→이 팀으로 시작의 전체 너비 흐름을 만든다.
2. 팀장 카드 1개와 아래 팀원 카드, 기존 Avatar/Badge/Button/Form 토큰을 사용한다. 기본 항목은 이름/직책/역할/AI, 규칙/모델/세부 persona는 접힌 영역에 둔다.
3. 현재 프로젝트는 host 문맥에서만 기본 선택한다. session ID는 provider session 문자열 대신 Orca가 소유한 stable pane/session identity와 연결한다. 폴더 workspace를 `getKnownWorktreeById`로 처리한다.
4. 팀 선택 dialog는 저장 직후, terminal pane, native chat에서 공용으로 사용한다. 호출의 원본 session과 runtime target을 항상 넘긴다.
5. `AgentTeamRunCard`는 팀장 결론→팀원 실제 의견→근거 순서, 진행·중지·상세·추가 질문을 제공한다. source memberId로 렌더링하고 현재 편집한 팀 이름으로 과거 결과를 덮어쓰지 않는다.
6. 앱 입력에서만 명확한 팀명/별칭 호출을 처리한다. 부정문/인용/동명 후보는 자동 실행하지 않는다. 기존 @file 멘션과 충돌하지 않게 구조화된 팀 선택을 먼저 지원한다.
7. terminal 자연어는 기존 orchestration skill/CLI 진입을 확장하고 raw PTY 입력을 가로채지 않는다.

## 4. 반드시 유지할 실행 경계

- direct SSH의 tools/auth/process/artifact 소유자는 SSH host다. provider 부재나 연결 오류에 local fallback 금지.
- verdict는 `live` / `unverifiable` / `exited` 그대로 사용한다. `unverifiable`는 재실행·다른 멤버 대체의 근거가 아니다.
- `nativeChatRequiresLocalTranscript`는 direct SSH Grok/OMP transcript를 지원하지 않는다고 명시한다. 해당 host 조합에서 결과/후속 질문을 지원한다고 과장하지 말고 capability/해결 동작으로 표시하거나 remote artifact reader를 구현한다.
- paired runtime은 자신의 host에 transcript가 있으므로 direct SSH 제한을 그대로 적용하지 않는다.
- Windows 프로세스 작업은 `src/shared/child-process/`를 사용하고 새로운 direct `child_process` import를 만들지 않는다.
- 검수만 수행이 prompt 지침이면 이를 실제 sandbox 권한으로 표시하지 않는다.

## 5. 검증

- 공용 schema/정책: main 정확히 1개, 같은 AI 복수 멤버, provider 변경시 persona/memberId 유지, 인용·부정·동명 호출, scope allow/deny 우선순위.
- Repository: revision 충돌, 팀+binding 원자 저장, 같은 요청 재생, 다른 payload 동일 key 충돌, snapshot 불변, 기존 V1/V2 데이터 보존.
- Service/RPC: 별도 팀장 실행, 실제 실행된 2명만 원문 출력, 필수 멤버 실패, auth/provider 불가, SSH `unverifiable`, followup 작성자 검증·scope 재검사, old host capability 차단.
- UI: 두 입력으로 생성→수정→프로젝트/세션 적용→바로 시작, 추천 실패 후 입력 유지, 좁은 설정창, 키보드 조작, 특정 멤버 후속 질문.
- 명령: 변경 파일 대상 `pnpm exec vitest run --config config/vitest.config.ts …`, `pnpm run typecheck`, 변경 파일 lint/format, `git diff --check`.
- rendered Orca UI는 `$electron` skill 탐색 후 Playwright CDP로 확인한다. computer-use는 사용하지 않는다. 이 workspace에 해당 skill이 보이지 않으면 전역 skill을 찾아 지침을 확인한다.
- mocked 실행, 실제 CLI 결과, Electron 화면 확인을 별개 검증으로 보고한다. 기존 미커밋 작업의 실패가 있으면 새 기능 실패와 구분한다.

## 6. 완료 기록

구현 후 `_workspace/02_impl_summary.md`에 실제 변경·검증·남은 환경 제한을 기록하고, 독립 self-review 단계에서 `_workspace/03_self_review.md`를 작성한다. 커밋/푸시는 이번 요청 범위에 포함하지 않는다.
