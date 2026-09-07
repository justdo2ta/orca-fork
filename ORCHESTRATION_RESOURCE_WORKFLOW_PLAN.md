# 오케스트레이션 리소스·관제·충돌 감지 구현 계획

## 목표

Orca에 등록된 프로젝트와 각 실행 호스트의 전역 AI 리소스를 플레이북 단계에 연결하고, 실행 상태를 한 화면에서 관제하며, 리소스 검색·비교·복구와 정책 충돌 감지를 제공한다.

이번 범위는 다음 네 기능이다.

1. Skill·MCP 가져오기 및 워크플로 단계 연결
2. 실행 관제 화면
3. Agent Resources 통합 검색·비교·변경 이력
4. 규칙 충돌 감지

기존 정책 우선순위 `명시 실행 > 프로젝트 > 전역 > 기본값`과 Run 시작 시 저장되는 불변 정책 스냅샷은 유지한다.

## 제품 원칙

- **등록된 범위만 검색한다.** 프로젝트 범위는 Orca에 등록된 프로젝트의 대표 루트만 포함한다. 임의 디렉터리, 발견만 된 worktree, 시스템 전체 파일은 검색하지 않는다.
- **전역은 파일시스템 루트가 아니다.** 전역 범위는 선택한 실행 호스트에서 Orca가 알고 있는 에이전트 홈과 플러그인 Skill 루트, 명시적으로 지원하는 전역 설정 파일만 뜻한다.
- **실행 호스트가 사실의 소유자다.** 파일 검색, Skill 발견, MCP 검사, 프로세스 상태와 변경 이력은 해당 로컬·WSL·SSH·paired runtime 호스트에서 처리한다.
- **관측 불가를 실패로 바꾸지 않는다.** 원격 연결이 끊기면 상태는 `확인 불가(unverifiable)`이며 `실패`나 `종료`로 표시하지 않는다.
- **참조와 복사를 구분한다.** 단계에 리소스를 연결하는 기본 동작은 참조다. 프로젝트 복사는 별도 명시적 작업이며 실행 전에 대상과 변경 내용을 보여준다.
- **비밀값을 정책에 저장하지 않는다.** MCP 환경 변수 값, 토큰, 비밀번호는 플레이북과 Run 스냅샷에 넣지 않는다. 입력에는 호스트가 해석하는 secret reference만 허용한다.
- **검증 결과의 근거를 표시한다.** `설정에서 확인`, `실행 호스트에서 확인`, `확인 불가`를 구분하고 추정치를 사실처럼 표시하지 않는다.

## 현행 구현과 선행 제약

이 계획은 현재 구현의 강제 범위를 과장하지 않는다.

- v2 runtime은 worker allowlist, 최대 병렬 수, Task stage, stage access와 동시에 활성인 exact file write claim 충돌을 dispatch transaction에서 강제한다.
- glob·디렉터리 path claim은 아직 advisory이며 파일시스템 sandbox가 아니다.
- 정책 snapshot이 포함된 Run의 paired runtime worker 시작은 optional policy capability가 없으면 `policy_remote_capability_required`로 거부된다.
- Task·Dispatch에는 `stageId`, retry/handoff 계보가 additive v31 필드로 저장된다. legacy row는 추정 backfill하지 않는다.
- MCP parser와 host-owned source registry는 workspace·Cursor·Claude JSON 형식을 지원한다. Codex TOML MCP와 live handshake는 아직 지원하지 않는다.
- native·WSL·direct SSH host-owned preflight와 dispatch hash fence는 구현됐다. fixed-host paired preflight와 durable decision gate는 아직 없으므로 fail-closed 한다.

## 사용자 흐름

### 플레이북 작성

1. 사용자가 워크플로 단계를 선택한다.
2. `리소스 연결`을 열고 Skill 또는 MCP를 검색한다.
3. 현재 프로젝트, 전역, 다른 등록 프로젝트 중 허용된 범위를 선택한다.
4. 입력, 필요한 접근 권한, 승인 시점과 필수 여부를 설정한다.
5. Orca가 정적 충돌 검사를 즉시 수행한다.
6. 저장 또는 활성화 전에 선택한 실행 호스트에서 사전 검사를 수행한다.

### 실행

1. Orca가 적용할 플레이북과 프로젝트를 확정한다.
2. 모든 단계 리소스를 실제 실행 호스트의 정확한 파일·서버로 해석한다.
3. 정책, 리소스 식별자, 콘텐츠 해시, 검사 결과를 Run 스냅샷에 저장한다.
4. 필수 리소스 누락이나 확정된 권한 충돌은 실행을 막는다.
5. 연결 문제처럼 판단할 수 없는 상태는 decision gate로 사용자에게 넘긴다.
6. 각 단계 디스패치 직전에 해시와 가용성을 다시 확인한다.

### 관제

1. 사용자가 `오케스트레이션 > 실행`에서 진행 중 Run을 연다.
2. Codex coordinator와 worker별 상태, 현재 단계, 마지막 구조화 메시지, 경과 시간과 토큰 정보를 본다.
3. 필요한 경우 중단, 재시도, Codex 이관을 요청한다.
4. 같은 작업의 완료된 시도 또는 복수 리뷰 결과를 나란히 비교한다.

### 리소스 검색과 복구

1. 사용자가 `Agent Resources > 전체 검색`에서 검색어와 범위를 선택한다.
2. Orca에 등록된 프로젝트 및 등록된 실행 호스트의 전역 리소스만 검색한다.
3. 결과에서 파일 열기, 전역·프로젝트 비교, 참조 플레이북 역추적을 수행한다.
4. Orca 편집기로 저장한 파일은 변경 이력을 보고 이전 버전으로 복구할 수 있다.

## 정보 구조와 화면 설계

### 오케스트레이션 설정

기존 플레이북 편집 화면에 단계별 `연결된 리소스` 섹션을 추가한다.

- 단계 카드에는 Skill 수, MCP 수, 검증 상태를 작은 배지로 표시한다.
- `리소스 연결`은 검색 가능한 command dialog로 연다.
- 고빈도 필터인 `Skill / MCP`, `프로젝트 / 전역`은 항상 보인다.
- 호스트, 제공 에이전트, 전송 방식, 상태는 상세 필터에 둔다.
- 선택 후에는 입력·권한·필수 여부만 있는 짧은 설정 sheet를 연다.
- 프로젝트에 없는 전역 Skill에는 `프로젝트로 복사`를 보조 동작으로 제공한다.
- 플레이북 저장 버튼 위에 blocker, warning, info 개수를 표시한다.

### 실행 관제 화면

Settings 안에 넣지 않고 주 작업 영역의 `오케스트레이션` 화면으로 제공한다.

```text
Run 목록 | Run 헤더와 전체 진행률
         | Codex coordinator
         | 단계 타임라인
         | ├─ Claude 검토 카드
         | ├─ Grok 검토 카드
         | └─ Codex 구현 카드
         | 선택 카드의 메시지·결과·제어 drawer
```

- Run 목록: 실행 중, 사용자 확인 필요, 완료, 실패, 확인 불가 필터
- Run 헤더: 적용 플레이북, 적용 근거, 프로젝트, 시작 시각, 전체 경과 시간
- 에이전트 카드: 상태, 현재 작업, 마지막 구조화 메시지, heartbeat 시각, 경과 시간, 토큰
- 제어 동작: `중단`, `재시도`, `Codex로 이관`; 위험한 동작은 결과와 다음 효과를 확인한다.
- 결과 비교: 같은 stage 또는 같은 task 계보의 완료 결과만 선택 가능하며 2~3개 열로 비교한다.
- 원문 출력은 상세 drawer에서 불러오고 목록 갱신 때 모든 transcript를 반복 전송하지 않는다.

상태는 다음처럼 계산한다.

| 표시 상태        | 근거                                              |
| ---------------- | ------------------------------------------------- |
| 대기             | 준비된 Task에 활성 Dispatch가 없음                |
| 작업 중          | 쓰기 단계의 Dispatch가 활성이고 worker가 `live`   |
| 검토 중          | review 단계의 Dispatch가 활성이고 worker가 `live` |
| 사용자 확인 필요 | 미해결 question 또는 decision gate가 존재         |
| 완료             | Task와 현재 Dispatch가 완료됨                     |
| 실패             | Task 또는 현재 Dispatch가 실패로 확정됨           |
| 확인 불가        | 실행 호스트가 worker 상태를 증명하지 못함         |

`마지막 메시지`는 orchestration message를 우선 사용한다. Transcript의 마지막 assistant 문장은 결과나 상태로 간주하지 않고 별도 미리보기라고 표시한다.

### Agent Resources

기존 프로젝트 단일 파일 목록은 유지하고 상단에 `프로젝트`와 `전체 검색` 탭을 둔다.

전체 검색 필터:

- 범위: 전체, 전역, 프로젝트
- 프로젝트: Orca에 등록된 프로젝트만
- 실행 호스트: 로컬, WSL, SSH, paired runtime
- 종류: instructions, skills, MCP, prompts, agent config, other
- 에이전트: Codex, Claude, Grok 및 현재 Orca가 지원하는 provider

결과 행에는 `이름 · 종류 · 범위 · 프로젝트/호스트 · 상대 경로 · 수정 시각`을 표시한다. 검색 snippet에는 비밀값을 노출하지 않는다.

`참조 위치` drawer는 구조화된 플레이북 바인딩만 역추적한다. 자유 텍스트 프롬프트에 우연히 포함된 파일명은 사용 관계로 단정하지 않는다.

`전역과 프로젝트 비교`는 같은 논리 키끼리 연결한다.

- instructions/config: provider + 표준 파일 슬롯
- Skill: provider + Skill 이름
- MCP: provider/config format + server 이름
- prompts: provider + 상대 논리 경로

자동 연결이 모호하면 사용자가 비교 대상을 직접 선택한다. 에이전트별 상속 규칙이 확인되지 않은 파일은 어느 쪽이 최종 적용된다고 표시하지 않는다.

## 데이터 계약

### 플레이북 정책 v2

현재 `schemaVersion: 1` row를 v2 JSON으로 덮어쓰지 않는다. 같은 DB를 구버전 Orca가 열 수 있으므로 v2 정책과 assignment는 additive한 `orchestration_playbooks_v2`, `orchestration_playbook_assignments_v2` 테이블에 저장한다.

- v1 승격은 원본을 유지하고 v2 playbook으로 복제하는 명시적 작업이다.
- 새 runtime도 버전과 무관하게 `명시 실행 > 프로젝트 > 전역 > 기본값`을 지킨다. 같은 자동 범위에 v2 assignment가 있으면 v1 assignment 대신 v2를 선택한다.
- 구버전 runtime은 새 테이블을 모르므로 기존 v1 정책만 계속 사용한다.
- UI는 v2와 원본 v1의 분기 상태를 표시하며 자동 양방향 동기화를 시도하지 않는다.
- v2 저장은 `expectedRevision`을 요구하고, 활성 v2 assignment의 revision 재핀까지 한 transaction에서 수행한다. 현재 v1 save가 assignment를 함께 갱신하는 계약도 유지한다.
- Run snapshot은 해석된 전체 v2를 불변 복사하고 원본 v1 lineage가 있으면 함께 기록한다.

이 방식은 old host가 v2 JSON을 읽다가 하드 실패하는 것을 피한다. v2 Run이나 v2 resource binding을 paired host로 보낼 때는 별도 optional capability가 필수이며, capability가 없으면 v1로 조용히 강등하지 않고 실행을 거부한다.

```ts
type OrchestrationStageV2 = {
  id: string
  name: string
  agent: 'codex' | 'claude' | 'grok'
  mode: 'plan' | 'review' | 'implementation' | 'integration' | 'verification'
  dependsOn: string[]
  requiredAccess: 'read-only' | 'write'
  pathClaims: {
    read: string[]
    write: string[]
  }
  resourceBindings: StageResourceBinding[]
}

type StageResourceBinding = {
  id: string
  kind: 'skill' | 'mcp'
  selector: AgentResourceSelector
  required: boolean
  approval: 'inherit' | 'before-use'
  inputs: StageResourceInput[]
}

type AgentResourceSelector = {
  scope: 'run-project' | 'global' | 'fixed-project'
  projectId?: string
  executionHost: { kind: 'run-host' } | { kind: 'fixed'; environmentId: string }
  provider: string
  logicalKey: string
  sourceHint?: string
}

type StageResourceInput = {
  name: string
  value:
    | { kind: 'literal'; value: string }
    | { kind: 'template'; value: string }
    | { kind: 'secret-ref'; reference: string }
}
```

규칙:

- `fixed-project`는 프로젝트 범위 플레이북에서만 허용한다.
- `run-host`는 Run이 실행되는 host에서만 selector를 해석한다. 한 프로젝트가 local·WSL·SSH에 모두 등록되어 있어도 후보를 합치지 않는다.
- `fixed` host는 Orca에 등록된 실행 환경만 지정할 수 있으며, Run host와 다르면 capability가 있는 paired 실행으로만 사용한다.
- `sourceHint`는 동일 이름 후보를 좁히는 비밀이 아닌 안정 식별자이며 절대 경로를 정책의 논리 ID로 쓰지 않는다.
- 입력 개수와 길이를 제한한다. template 변수는 Orca가 정의한 allowlist만 허용한다.
- MCP 환경 변수 값과 인증 헤더는 selector, input, snapshot에 저장하지 않는다.
- Skill 호출은 provider에 맞는 구조화된 preamble 조각으로 렌더링한다. 자유 텍스트에 경로를 이어 붙이지 않는다.

### 리소스 인벤토리

```ts
type AgentResourceDescriptor = {
  id: string
  logicalKey: string
  kind: 'instructions' | 'skill' | 'mcp' | 'prompt' | 'agent-config' | 'other'
  scope: 'global' | 'project'
  projectId: string | null
  executionHostId: string
  provider: string | null
  displayName: string
  sourceHint: string
  relativePath: string
  contentHash: string | null
  modifiedAt: number | null
  availability: 'available' | 'missing' | 'unverifiable' | 'invalid'
  evidence: 'filesystem' | 'skill-discovery' | 'mcp-config' | 'last-known'
}
```

`id`는 실행 호스트, 범위, 프로젝트, provider, 정규화된 source identity로 만든다. 서로 다른 호스트의 같은 절대 경로를 같은 리소스로 취급하지 않는다.

### Run 리소스 스냅샷

Run 생성 시 정책 스냅샷과 별도로 해석 결과를 저장한다.

```ts
type OrchestrationRunResourceSnapshot = {
  runId: string
  stageId: string
  bindingId: string
  resourceId: string
  executionHostId: string
  contentHash: string | null
  sanitizedSummary: unknown
  availability: 'available' | 'missing' | 'unverifiable' | 'invalid'
  checkedAt: string
}
```

파일 원문과 비밀값은 저장하지 않는다. 디스패치 직전에 content hash가 달라지면 기존 Run을 조용히 새 리소스로 실행하지 않고 decision gate를 연다.

### 변경 이력

변경 이력은 Git 유무와 관계없이 작동하며 실행 호스트가 소유한다.

```ts
type AgentResourceRevision = {
  id: string
  resourceId: string
  beforeHash: string
  afterHash: string
  actor: 'user'
  createdAt: string
  reason: 'edit' | 'copy' | 'restore'
  encryptedContentRef: string | null
}
```

- 저장은 `expectedContentHash`를 요구하는 compare-and-swap 방식으로 한다.
- 외부 변경이 감지되면 덮어쓰지 않고 비교·다시 불러오기·새 파일로 저장을 제시한다.
- 기본 보존은 파일당 50개, 30일이며 호스트별 설정으로 조정한다.
- 복구도 새 revision을 만드는 순방향 작업으로 처리한다.
- MCP처럼 비밀이 포함될 수 있는 파일은 호스트 secure storage로 암호화할 수 있을 때만 원문 이력을 저장한다. 불가능하면 복구 기능을 비활성화하고 그 이유를 표시한다.

## Skill·MCP 연결과 사전 검사

### 실행 호스트별 전역 allowlist

전역 검색은 코드에 등록된 source만 사용한다. 초기 allowlist는 다음과 같다.

| 종류  | 현재 등록 source                                                                                                                                                | 첫 버전 처리                                                                                 |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Skill | Codex, Agent Skills, Claude, Codex plugin cache, Grok, OpenCode, Pi, OMP, Hermes, Prime Agent, Gemini, Antigravity, Cursor, Droid, Continue, Trae, Augment home | 기존 `buildSkillDiscoverySources`가 반환하는 host-owned root만 검색                          |
| MCP   | `.mcp.json`, `.cursor/mcp.json`, `.claude.json`, `.claude/mcp.json`                                                                                             | source registry가 명시적으로 home 소유로 연결한 후보만 전역으로 검색                         |
| MCP   | Codex `config.toml`                                                                                                                                             | 현재 미지원으로 표시하고 parser·마스킹·writer가 추가되기 전에는 검색·편집·연결 대상에서 제외 |

경로 문자열을 UI나 shared contract에 직접 복제하지 않는다. main process의 source registry가 기존 Skill discovery와 MCP candidate 정의를 adapter로 감싸고, 각 descriptor에 source ID와 실행 호스트 ID를 부여한다.

### Skill

기존 `skills.discover`와 `DiscoveredSkill`을 인벤토리의 기준으로 사용한다.

- 전역: provider home, shared agent home, plugin cache
- 프로젝트: 선택한 등록 프로젝트의 `.agents`, `.claude`, `.grok` 등 기존 Skill discovery roots
- provider, source kind, root 상태와 canonical identity를 유지한다.
- `missing`과 root scan `unavailable`을 구분한다.

연결 방식:

- `참조`: 현재 위치를 그대로 사용한다.
- `프로젝트로 복사`: 설치 미리보기 후 지원되는 프로젝트 Skill destination에 복사한다.
- `설치 안내`: playbook import에 provenance가 있고 현재 호스트에 없는 경우에만 기존 managed install 흐름으로 연결한다.
- provenance가 없으면 자동 설치를 제안하지 않고 필요한 이름과 원본 위치만 안내한다.

### MCP

기존 MCP config parser와 마스킹된 server summary를 사용한다.

- 설정 검사: JSON 구조, server 이름, transport, command/url, 환경 변수 키만 확인
- 실행 파일 검사: stdio command가 실행 호스트에서 해석되는지 확인
- live handshake: 사용자가 요청하거나 필수 리소스의 실행 사전 검사 때 `initialize`와 `tools/list`까지만 수행
- 실제 MCP tool은 사전 검사에서 호출하지 않음
- HTTP 연결과 stdio 프로세스는 제한 시간과 취소를 지원하고 실행 호스트에서 정리
- 응답에는 tool 이름과 서버 capability만 반환하고 인증값·환경 변수 값·원문 응답은 저장하지 않음

MCP가 표준화된 권한 목록을 제공하지 않으면 `권한 확인 불가`로 표시한다. command, URL 또는 Skill 문구만 보고 AWS 계정 권한이나 쓰기 가능 여부를 추정하지 않는다.

## 규칙 충돌 감지

검증은 세 시점에 수행한다.

1. **작성 시 정적 검사**: renderer와 shared pure validator
2. **저장·활성화 검사**: Run home runtime에서 프로젝트·전역 정책과 리소스 인벤토리를 함께 검사
3. **실행 검사**: 실제 실행 호스트에서 리소스와 worker 상태 확인

```ts
type OrchestrationDiagnostic = {
  code: string
  severity: 'blocker' | 'warning' | 'info'
  path: string
  stageId?: string
  bindingId?: string
  message: string
  evidence: string[]
  remediation: OrchestrationRemediation[]
}
```

| 검사                                                    | 작성 시 판정                              | 실행 시 판정                                       |
| ------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------- |
| 프로젝트 정책이 전역 정책을 덮어씀                      | 정상적인 `info`; 실제 적용값과 출처 표시  | 적용 snapshot에 출처 저장                          |
| read-only worker에 `requiredAccess: write` 단계 할당    | warning; 현재 preamble-only 제약임을 표시 | stage-aware scheduler가 구현된 뒤 dispatch blocker |
| v1 구현·통합 단계를 read-only worker에 할당             | warning; v2 승격 시 명시적 선택 요구      | 기존 동작 유지                                     |
| 동일한 정확한 파일을 둘 이상의 쓰기 단계가 동시에 claim | warning; 선언 충돌                        | 활성 dispatch claim과 겹치면 scheduler blocker     |
| glob/디렉터리 범위가 겹칠 가능성이 있으나 확정 불가     | warning                                   | decision gate                                      |
| 필수 Skill·MCP가 `missing` 또는 `invalid`               | inventory 근거가 있으면 blocker           | blocker                                            |
| 필수 리소스가 `unverifiable`                            | warning                                   | warning + decision gate                            |
| 같은 host에서 선택자가 둘 이상의 리소스로 해석됨        | blocker; 정확한 source 선택 요구          | blocker                                            |
| 워크플로 의존성 순환                                    | blocker; 기존 cycle validator 재사용      | blocker                                            |
| 리소스 hash가 Run 시작 후 변경됨                        | 해당 없음                                 | blocker + 새 snapshot 승인 gate                    |

순환 의존성, 같은 host 안의 모호한 리소스 선택과 확정된 필수 리소스 누락은 gate로 우회할 수 없다. access와 path claim은 scheduler가 단계·활성 dispatch를 기준으로 강제하기 전에는 advisory다. scheduler 강제 이후에도 이는 선언된 할당을 막는 기능이며, 에이전트 프로세스가 claim 밖 파일을 쓰지 못하게 만드는 파일시스템 sandbox는 별도 범위다.

## 실행 관제 계약

관제 상태와 결과 비교를 재현하려면 v31에 다음 nullable 축을 먼저 추가한다.

- `tasks.stage_id`: Run snapshot의 stage ID. 기존 Run은 `null`이며 일반 작업으로 표시한다.
- `dispatch_contexts.retry_of_dispatch_id`: 바로 이전 attempt. foreign key가 끊겨도 원본 ID는 보존한다.
- `dispatch_contexts.attempt_index`: 같은 Task 안의 결정론적 시도 번호.
- `dispatch_contexts.handoff_reason`: `retry`, `codex-handoff`, `manual` 중 하나.

새 mutation은 이 필드를 기록하고 기존 row는 추정 backfill하지 않는다. 따라서 `검토 중` 상태와 stage별 결과 비교는 `stage_id`가 있는 Run에서만 제공하며, 구형 Run은 `작업 중`과 Task 단위 결과만 표시한다.

목록이 기존 `workerShow`와 `workerRead`를 worker 수만큼 반복 호출하지 않도록 Run home에 집계 read RPC를 추가한다.

```ts
type OrchestrationRunInspection = {
  run: RunSummary
  effectivePolicy: OrchestrationRunPolicySnapshotInspection
  resources: OrchestrationRunResourceSnapshot[]
  tasks: TaskInspection[]
  workers: WorkerInspection[]
  gates: GateInspection[]
  observedAt: string
}
```

- Task, Dispatch, structured messages, worker record는 한 DB snapshot에서 읽는다.
- worker liveness는 host-owned observation으로 병렬 조회하되 동시성을 제한한다.
- 목록 응답에는 transcript 본문을 넣지 않는다.
- 선택한 worker만 기존 `workerRead` pagination으로 상세 출력을 읽는다.
- 새 RPC는 optional capability로 광고한다. 구버전 host에서는 기존 `runShow`, `taskList`, `workerShow` 조합으로 제한된 화면을 제공한다.
- 별도 stream opcode는 추가하지 않는다. 화면이 보일 때 2초, background에서 10초 간격으로 coalesced refresh하고 동일 요청은 취소·대체한다.

토큰 표시:

- provider session과 정확히 연결된 usage record가 있으면 `보고된 토큰`으로 표시한다.
- session 단위 총량만 있으면 시작 baseline과 현재 값의 차이를 `추정`으로 표시한다.
- 연결할 수 없으면 `집계 불가`로 표시한다. 텍스트 길이로 토큰을 추정하지 않는다.

제어 동작:

- `중단`: 기존 `workerStop`을 호출하고 반환된 host verdict를 그대로 표시한다.
- `재시도`: 실패·중단이 확정된 Dispatch에 대해 같은 Task의 새 attempt를 `retryOf`로 시작한다.
- `Codex로 이관`: 현재 attempt를 확정 종료한 뒤 Codex로 새 attempt를 시작한다. `unverifiable`인 worker와 같은 worktree에 중복 writer를 실행하지 않는다.
- stop 결과가 불명확하면 `확인 불가` 상태를 유지하고 `abandon`과 `새 격리 worktree에서 재시도`를 별도 고급 선택지로 제공한다.
- 모든 mutation은 기존 durable orchestration request envelope를 사용한다.

결과 비교는 `taskId`, `stageId`, `retryOf` 계보로 묶는다. `worker_done`의 result, 구조화 메시지, archive된 출력의 사용자가 선택한 부분을 보여주되 자동으로 승자를 선언하지 않는다.

paired runtime 제어는 `orchestrationPolicyV2`와 `orchestrationRunInspection` capability를 각각 협상한다. 정책 snapshot은 새 optional RPC field로 보내며, old host가 capability를 광고하지 않으면 기존 `policy_remote_capability_required` 거부를 유지한다. 새 stream opcode는 만들지 않는다.

## 통합 검색 아키텍처

`AgentResourceIndexService`를 실행 호스트별로 둔다.

```text
Renderer
  └─ Agent Resource query router
       ├─ local host index
       ├─ WSL-owned index
       ├─ paired runtime index
       └─ direct SSH relay index
```

- local·paired runtime: 해당 runtime이 인덱스를 생성한다.
- WSL: 기존 WSL 실행 경계 안에서 스캔한다.
- direct SSH: relay의 optional resource-index capability가 있을 때만 원격에서 스캔한다.
- 구버전 relay 또는 연결 단절은 해당 host row를 `unverifiable`로 반환한다. client가 같은 경로를 로컬에서 대신 읽지 않는다.
- 동일 머신을 paired runtime과 SSH로 함께 등록한 경우 자동 병합하지 않고 host identity를 분리한다.

인덱싱 제한:

- 등록 프로젝트의 대표 루트와 명시적 전역 allowlist만 사용
- 기존 resource category classifier 재사용
- symlink directory 미탐색, traversal 차단
- 기본 파일당 1 MiB, 프로젝트당 2,000개, 호스트당 20,000개
- binary 파일은 metadata만 저장
- 변경 watcher + 주기적 검증, 요청 취소, host generation fence 지원
- snippet 생성 전에 MCP·agent config의 비밀 패턴 마스킹
- 대규모 검색은 host별 pagination 후 renderer에서 bounded merge

로컬/paired runtime은 host-local SQLite FTS를 사용할 수 있다. direct SSH relay는 영구 저장 보안 정책이 없으므로 첫 버전에서는 bounded memory index를 사용하고 disconnect 후 재구축한다.

## 저장소 변경 위치

### Shared contracts

- `src/shared/orchestration-playbook-types.ts`: v1/v2 union, stage resource binding
- `src/shared/orchestration-playbook-validation.ts`: 정적 validator와 diagnostic codes
- `src/shared/agent-resource-index.ts`: resource descriptor, query, page, revision contracts
- `src/shared/orchestration-run-inspection.ts`: 관제 집계 응답
- `src/shared/protocol-version.ts`: 새 optional runtime/relay capability 이름

### Runtime and main

- `src/main/runtime/orchestration/db/schema/`: v31 migration, Run resource snapshots, resource revisions metadata
- `src/main/runtime/orchestration/db/playbooks/`: v2 save/read와 reference reverse lookup
- `src/main/runtime/orchestration/resource-preflight/`: selector resolution, Skill/MCP 검사, hash fence
- `src/main/runtime/orchestration/diagnostics/`: activation/run diagnostics
- `src/main/runtime/rpc/methods/orchestration-run-inspection.ts`: 집계 관제 read RPC
- `src/main/agent-resources/`: source registry, index, search, history, restore
- `src/main/runtime/rpc/methods/agent-resources.ts`: paired runtime read/mutation RPC
- `src/main/ssh/`와 relay handler: capability-gated search/history/preflight

### Renderer

- `OrchestrationPlaybookWorkflow.tsx`: 단계 리소스 요약과 entry action
- 새 `OrchestrationStageResources.tsx`: 바인딩 목록
- 새 `OrchestrationResourcePicker.tsx`: 검색 command dialog
- 새 `OrchestrationDiagnosticsPanel.tsx`: 충돌 결과와 remediation
- 새 `src/renderer/src/components/orchestration-monitor/`: Run 목록, 타임라인, worker drawer, 결과 비교
- `AgentResourcesPane.tsx`: 프로젝트/전체 검색 탭
- 새 `AgentResourceSearchPane.tsx`, `AgentResourceDiffView.tsx`, `AgentResourceHistorySheet.tsx`

UI는 `docs/STYLEGUIDE.md`, `main.css` token과 기존 shadcn primitive만 사용한다. 긴 목록은 검색·pagination 또는 virtualization을 적용한다.

## 구현 단계

### Stage 0 — 호환·집행·데이터 선행 기반

구현 상태: backend 계약 완료(2026-08-25). v2 renderer editor는 Stage 2에서 구현했다. diagnostics panel은 후속 작업이다.

- additive v2 playbook/assignment 저장 방식과 v1 clone 승격
- `executionHost` selector 축과 host별 전역 source registry
- `tasks.stage_id`, dispatch retry/handoff 계보와 v31 migration
- scheduler가 강제할 수 있는 stage/access/활성 path claim 계약
- paired runtime 정책 전달용 optional capability와 fail-closed fallback
- 현행 v1 assignment 저장 시 atomic revision 재핀 회귀 테스트

완료 기준:

- old build가 같은 DB를 열어도 기존 v1 playbook과 Run을 정상 사용한다.
- v2 playbook은 old build에 손상되거나 v1로 오해되어 자동 적용되지 않는다.
- 한 프로젝트의 local·WSL·SSH 리소스가 selector 해석에서 섞이지 않는다.
- paired host가 capability를 광고하지 않으면 정책이 조용히 누락되지 않고 명시적으로 거부된다.
- access/path claim UI는 scheduler 강제 전에는 advisory, 강제 후에는 dispatch blocker로 동일하게 재현된다.

### Stage 1 — 계약과 진단 기반

구현 상태: backend 계약 완료(2026-08-25). v2 reader/writer·lineage, resource descriptor/selector resolution, cycle/access/path/resource diagnostic, stage-aware dispatch gate, DB v31 Run resource snapshot과 mixed-version policy fence를 구현했다. 실제 host inventory adapter와 preflight 연결은 Stage 2에서 구현했다.

- additive 플레이북 v2 reader/writer와 v1 lineage
- resource descriptor/selector/diagnostic 계약
- cycle, access, selector 정적 검사와 stage-aware dispatch gate
- DB v31 migration과 Run resource snapshot
- 테스트 fixture와 mixed-version capability fence

추가 완료 사항:

- Run resource snapshot은 v2 정책 binding 전체와 1:1로 일치해야 하며 Run 생성 transaction에서 fail-closed로 저장한다.
- snapshot은 Task 생성 전에만 최초 기록할 수 있고 이후 동일 값 재확인만 허용한다.
- sanitized summary는 Skill/MCP/file별 allowlist schema를 사용하며 MCP command·URL·환경값·원문은 저장하지 않는다.
- host 재검사 결과의 identity, availability, content hash를 snapshot과 비교하는 pure diagnostic 계약을 추가했다.

완료 기준:

- 기존 v1 플레이북과 Run snapshot을 그대로 읽고 수정하지 않는다.
- v2 왕복 저장과 revision 증가가 결정론적이다.
- advisory와 실제 blocker의 구분 테스트가 통과한다.

### Stage 2 — Skill·MCP 연결과 preflight

구현 상태: 핵심 backend와 기본 renderer editor 완료(2026-08-25).

- [완료] 기존 Skill discovery와 MCP inspection adapter
- [완료] native·WSL·direct SSH relay host-owned Run preflight
- [완료] dispatch 직전 resource identity·availability·hash fence
- [완료] reverse reference lookup RPC
- [완료] additive v2 편집, v1 원본 보존 승격, 단계 access/path claim과 Skill·MCP binding editor
- [완료] native/paired runtime-owned 전역·등록 프로젝트 resource picker
- [완료] folder workspace와 다중 host에서 정식 project ID 유지
- [완료] missing/invalid/ambiguous fail-closed, unverifiable와 before-use decision-required
- [남음] WSL·direct SSH picker 목록 조회. Run preflight와 dispatch fence는 이미 host-owned로 동작한다.
- [남음] 참조 대상 프로젝트 복사 preview와 provenance 기반 설치 안내
- [남음] fixed-host paired runtime preflight와 capability routing
- [남음] durable decision gate, 승인 UI와 diagnostics panel
- [남음] MCP live handshake와 Codex TOML MCP

완료 기준:

- Run preflight는 로컬·WSL·SSH에서 host ownership과 `unverifiable`을 정확히 유지하고, paired runtime은 협상된 정책 capability가 있을 때만 실행된다.
- MCP secret 값이 RPC, 로그, 정책 snapshot에 나타나지 않는다.
- 필수 리소스 missing/invalid가 실행을 막는다.
- picker의 WSL·direct SSH 조회, fixed-host, 복사·설치와 decision gate가 구현된 뒤 Stage 2 전체를 완료로 전환한다.

### Stage 3 — 실행 관제

- Run inspection 집계 RPC와 fallback projection
- Run 목록, 단계 타임라인, worker drawer
- 중단, 재시도, Codex 이관
- 결과 비교와 token provenance label

완료 기준:

- 상태가 DB와 host observation에서 결정론적으로 재현된다.
- SSH 연결 단절은 `확인 불가`로 남는다.
- 중단·재시도·이관이 Dispatch authority와 one-writer 규칙을 우회하지 않는다.

### Stage 4 — 통합 검색·비교·이력

- 등록 프로젝트 + 전역 allowlist source registry
- host-local index와 query router
- 필터, reverse reference, 전역·프로젝트 비교
- optimistic save, 암호화된 history, restore-as-new-revision

완료 기준:

- 등록하지 않은 경로와 발견-only worktree가 결과에 포함되지 않는다.
- host 전환·외부 변경·느린 응답이 현재 editor 상태를 덮어쓰지 않는다.
- Git 없는 folder workspace에서도 비교와 복구가 동작한다.

### Stage 5 — 통합 검증

- 단위·DB migration·RPC·renderer interaction 테스트
- mixed client/host 및 old SSH relay fallback 테스트
- Windows path/command, WSL argv, Linux glibc packaging 점검
- Electron Playwright CDP로 전체 사용자 흐름 검증
- 성능 기준: local warm index의 1,000개 resource 검색 p95 200 ms 이하. cold index와 WSL·SSH·paired host는 별도 측정값과 timeout budget을 사용하며 관제 refresh는 terminal input을 지연시키지 않음

## 필수 테스트 행렬

| 영역   | 필수 사례                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------- |
| 정책   | v1 유지, v2 clone 승격, active assignment atomic 재핀, revision 충돌, explicit/project/global 우선순위         |
| Skill  | home/repo/plugin, 동일 프로젝트 local·WSL·SSH 격리, 중복 이름, missing/unavailable, 프로젝트 복사 preview      |
| MCP    | invalid JSON, stdio/http, env 마스킹, handshake timeout/cancel                                                 |
| 충돌   | cycle, read-only/write, exact overlap, uncertain glob overlap, hash drift                                      |
| 관제   | waiting/live/completed/failed/unverifiable, legacy null stage, question/gate, retry lineage                    |
| 제어   | local/paired/SSH stop, unknown stop, Codex 이관 one-writer fence                                               |
| 검색   | 등록 프로젝트만, 전역 allowlist, host pagination, stale response 차단                                          |
| 이력   | external edit, encrypted revision, retention, restore creates revision                                         |
| 호환성 | old build와 v2 additive DB 공존, new client/old host 정책 거부, old client/new host, old relay capability 없음 |
| 플랫폼 | macOS/Linux/Windows, WSL, folder workspace, Git worktree                                                       |

## 범위 제외

- Skill 또는 MCP가 요구하는 클라우드 IAM 권한을 명령·URL만 보고 자동 추론
- MCP tool을 사전 검사 명목으로 실제 호출
- 연결이 끊긴 SSH worker를 종료로 간주하고 같은 worktree에 writer 자동 재실행
- 자유 텍스트 프롬프트의 파일명 언급을 플레이북 참조로 자동 등록
- 전체 홈 디렉터리나 시스템 루트 검색
- 사용자 승인 없는 플레이북 자동 수정 또는 충돌 자동 해결

## 결정 사항

- 3번 검색 범위는 `Orca 등록 프로젝트 + 실행 호스트별 전역 allowlist`로 고정한다.
- 프로젝트 검색은 모든 Git worktree가 아니라 등록된 프로젝트 대표 루트를 기준으로 한다.
- Skill·MCP 바인딩은 참조가 기본이며 복사·설치는 명시적 동작이다.
- 전역 정책과 프로젝트 정책의 차이는 우선순위가 해결한 정상 override로 표시하며 무조건 오류로 취급하지 않는다.
- 토큰 수는 provenance가 있을 때만 표시하고 그렇지 않으면 `집계 불가`로 둔다.
- 네 기능은 별도 데이터 사일로가 아니라 공통 `AgentResourceDescriptor`와 diagnostics 계약을 사용한다.
- access/path claim은 Stage 0 scheduler gate 전에는 advisory이며 파일시스템 sandbox라고 표현하지 않는다.
- v2 정책은 기존 v1 row를 덮어쓰지 않는 additive 저장소에 둬 현재 실행 중인 구버전 Orca와 DB 충돌을 피한다.
- 동일 프로젝트의 리소스도 실행 호스트가 다르면 별도 descriptor와 selector 후보로 취급한다.

## Claude Code 리뷰 반영 기록

읽기 전용 리뷰는 Orca receipt 기준 Claude Code `model: opus`, `effort: high`로 수행했고 최초 판정은 `REVISE`였다.

| 핵심 지적                                   | 반영 결과                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 안내뿐인 access/path claim을 blocker로 표현 | Stage 0 scheduler gate 전에는 advisory로 정정                                               |
| selector에 실행 호스트 축이 없음            | `executionHost`를 필수화하고 local·WSL·SSH 후보를 분리                                      |
| paired runtime이 정책 Run을 거부함          | optional capability 협상과 fail-closed 선행 작업 추가                                       |
| v2와 old host/shared DB 호환이 불명확       | v1 row를 덮어쓰지 않는 additive v2 저장소와 clone 승격 채택                                 |
| stage/retry 계보가 없음                     | v31 nullable schema 축과 legacy 표시 규칙 추가                                              |
| 전역 allowlist가 추상적임                   | 현재 Skill source와 MCP 후보, Codex TOML 미지원 경계를 명시                                 |
| active assignment revision 파손 우려        | 현재 v1 save의 transaction 내 재핀을 확인했으므로 결함으로 수용하지 않고 회귀 테스트로 고정 |
| 성능·호환 테스트 범위가 넓고 모호함         | local warm 기준으로 한정하고 old build/host·다중 host·legacy Run 사례를 테스트 행렬에 추가  |
