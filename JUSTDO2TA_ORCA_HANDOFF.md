# Justdo2ta Orca 커스터마이징 인수인계

마지막 갱신: 2026-08-25  
상태: Stage 2 host-owned preflight, dispatch fence, v2 단계 리소스 편집기와 native runtime picker까지 구현 완료. 다음 작업은 Stage 2의 WSL·direct SSH picker, 복사·설치, fixed-host 실행과 durable decision gate다.

## 다음 세션 시작 지침

다음 세션은 아래 순서로 시작한다.

1. 루트 `AGENTS.md`, `docs/STYLEGUIDE.md`, 이 문서, `ORCHESTRATION_RESOURCE_WORKFLOW_PLAN.md`를 읽는다.
2. 반드시 `/Users/ihanju/orca-fork` 기본 작업 디렉터리에서 작업한다.
3. `git status --short`와 대상 파일 diff를 먼저 확인한다.
4. 현재 작업 트리는 대규모 미커밋 상태다. 다른 변경을 되돌리거나 정리하거나 일괄 stage하지 않는다.
5. UI 작업은 STYLEGUIDE와 `main.css` 토큰을 따르고, 가능하면 `$electron` Skill과 Playwright CDP로 실제 Electron 화면을 검증한다.
6. 외부 모델 리뷰 없이 자체 점검과 테스트로 검증한다.

다음 세션에 전달할 시작 프롬프트 예시:

> `/Users/ihanju/orca-fork/JUSTDO2TA_ORCA_HANDOFF.md`와 `ORCHESTRATION_RESOURCE_WORKFLOW_PLAN.md`를 읽고 현재 작업 트리를 재검증한 뒤 Stage 2의 WSL·direct SSH resource picker, 프로젝트 복사·설치 preview, fixed-host preflight와 durable decision gate를 이어서 진행해줘. 기존 미커밋 변경은 보존하고 외부 리뷰 없이 자체 점검해줘.

## 사용자 목표

- Codex를 메인 오케스트레이터, Claude와 Grok을 서브 에이전트로 사용한다.
- 오케스트레이션 플레이북을 저장·수정하고 전역 또는 Orca 등록 프로젝트에 적용한다.
- 적용 우선순위는 `명시 실행 > 프로젝트 > 전역 > 기본값`이다.
- 프로젝트별 AGENTS.md, CLAUDE.md, Skill, MCP, prompt, agent config를 쉽게 조회·수정한다.
- 기존에 실행 중인 Orca와 개발 빌드가 충돌하지 않아야 한다.
- UI는 한국어를 기본으로 하고 앱 이름은 `Justdo2ta Orca`를 사용한다.
- 제공한 배경 이미지를 기본 배경으로 사용하고 왼쪽 패널부터 탭, 작업 영역, 오른쪽 패널까지 이어지는 반투명 표면을 제공한다.

## 현재 구현된 범위

### 1. 오케스트레이션 플레이북

- 플레이북 생성, 저장, 수정, 삭제, 활성화 UI와 runtime 저장 경로를 구현했다.
- 전역 및 프로젝트 범위 assignment를 지원한다.
- Run 생성 시 effective policy와 적용 근거를 snapshot으로 고정한다.
- 정책 우선순위는 `명시 실행 > 프로젝트 > 전역 > 기본값`이다.
- additive v2 playbook/assignment 저장, v1 clone 승격, source v1 lineage와 revision CAS를 구현했다.
- v2 Run은 Task stage, worker allowlist, 최대 병렬 수, stage access, 정확한 파일 write claim 충돌을 dispatch transaction에서 강제한다.
- glob·디렉터리 claim은 아직 advisory이며, path claim은 파일시스템 sandbox가 아니다.
- 정책 snapshot이 포함된 Run을 capability 없는 paired runtime에서 실행하면 안전하게 거부한다.

주요 파일:

- `src/shared/orchestration-playbook-types.ts`
- `src/shared/orchestration-playbook-catalog.ts`
- `src/shared/orchestration-playbook-validation.ts`
- `src/shared/orchestration-playbook-samples.ts`
- `src/main/runtime/orchestration/db/playbooks/`
- `src/main/runtime/rpc/methods/orchestration-playbooks.ts`
- `src/main/runtime/orchestration/run-policy-guidance.ts`
- `src/renderer/src/components/settings/OrchestrationPlaybookManager.tsx`
- `src/renderer/src/hooks/useOrchestrationPlaybooks.ts`

내장 샘플 3개:

1. `Codex 주도 — 안전한 기능 개발`
2. `Codex 주도 — 병렬 스프린트`
3. `Codex 주도 — 릴리스 검토 및 복구`

### 2. Agent Resources 현재 구현

- 설정에 `에이전트 리소스` 섹션을 추가했다.
- Orca에 등록된 프로젝트를 선택하고 프로젝트의 AI 리소스 파일을 분류·조회·편집할 수 있다.
- 원격 실행 환경에서는 해당 host의 파일 경로로 routing하며 로컬 경로로 잘못 읽지 않도록 분리했다.
- 저장하지 않은 편집 내용이 있을 때 섹션 이동과 설정 닫기를 막는 discard guard를 추가했다.
- MCP 설정 표시 과정에서 secret으로 추정되는 값은 마스킹한다.

주요 파일:

- `src/renderer/src/components/settings/AgentResourcesPane.tsx`
- `src/renderer/src/components/settings/AgentResourceFileList.tsx`
- `src/renderer/src/components/settings/AgentResourceEditor.tsx`
- `src/renderer/src/hooks/useAgentResources.ts`
- `src/renderer/src/runtime/agent-resource-route.ts`
- `src/renderer/src/runtime/agent-resource-runtime.ts`
- `src/shared/mcp-server-inspection.ts`
- `src/shared/mcp-config.ts`

주의: 현재 구현은 프로젝트 단일 목록·편집이 중심이다. 전역과 모든 등록 프로젝트를 한 번에 검색하는 통합 검색, 비교, 참조 역추적, 변경 이력 복구는 아직 구현하지 않았다.

### 3. 한국어와 개발 앱 식별자

- 사용자에게 보이는 새 오케스트레이션·리소스 UI는 한국어로 구성했다.
- 개발 앱 표시 이름은 `Justdo2ta Orca`다.
- 개발 bundle과 user-data 경로를 별도로 사용해 일반 Orca 실행본과 충돌하지 않도록 했다.
- 현재 Electron 프로세스에서도 `Justdo2ta Orca: main.app` 이름을 확인했다.

주요 파일:

- `config/scripts/dev-electron-bundle-identity.mjs`
- `config/scripts/run-electron-vite-dev.mjs`
- `src/renderer/src/i18n/locales/ko.json`
- `src/renderer/src/i18n/locales/en.json`

### 4. 기본 배경과 전체 셸 반투명 처리

- 사용자 제공 이미지를 `src/renderer/src/assets/default-wallpaper.jpeg`로 추가했다.
- 앱 성능을 위해 3837×2162 원본을 2560×1442 progressive JPEG, 780,872 bytes로 축소했다.
- 배경은 `html.native-shell`에서만 활성화한다. 웹·원격 웹 셸은 기존 불투명 표면을 유지한다.
- 왼쪽 프로젝트 패널, 상단 title/tab strip, 탭, 터미널, 오른쪽 패널, 상태바, 설정 화면에 배경이 이어진다.
- 일반 앱 표면은 `--app-wallpaper-surface-opacity: 92%`를 사용한다.
- 터미널 기본 배경 불투명도는 0.78이며 사용자가 설정한 터미널 불투명도를 계속 존중한다.
- xterm의 중첩 inline background와 split root 중첩을 제거해 투명도가 여러 번 곱해지지 않는다.
- 탭은 92% strip 위에 투명한 행과 6% active overlay만 사용해 중첩 알파를 제거했다.
- 상시 `backdrop-filter`는 사용하지 않는다.
- 설정 화면의 왼쪽 navigation과 오른쪽 content는 sibling surface로 분리해 92%가 중첩되지 않게 했다.

주요 파일:

- `src/renderer/src/assets/main.css`
- `src/renderer/src/assets/terminal.css`
- `src/renderer/src/assets/default-wallpaper.jpeg`
- `src/renderer/src/assets/wallpaper-surface-style.test.ts`
- `src/renderer/src/assets/terminal-translucent-background.test.ts`
- `src/renderer/src/lib/left-sidebar-appearance.ts`
- `src/renderer/src/components/sidebar/index.tsx`
- `src/renderer/src/components/right-sidebar/index.tsx`
- `src/renderer/src/components/tab-group/TabGroupPanel.tsx`
- `src/renderer/src/components/tab-bar/drop-indicator.ts`
- `src/renderer/src/components/status-bar/StatusBar.tsx`
- `src/renderer/src/components/settings/Settings.tsx`
- `src/renderer/src/app-shell/AppRootSurfaces.tsx`
- `docs/STYLEGUIDE.md`

### 5. Stage 0 backend 계약

- DB v31에 `tasks.stage_id`, retry/handoff attempt 계보와 additive v2 table을 추가했다.
- v2 assignment의 활성화와 revision 재핀, v1 assignment 활성화를 `BEGIN IMMEDIATE` 경계 안에서 처리한다.
- local·WSL·SSH·paired runtime의 전역 Skill/MCP source ID가 섞이지 않는 host-owned registry를 추가했다.
- 민감한 resource input은 평문 대신 `secret-ref`만 허용하고 알려진 token 형태도 저장 전에 거부한다.
- token provenance는 `reported` / `estimated` / `unavailable`, 실행 host 판정은 `live` / `unverifiable` / `exited` 계약으로 고정했다.
- paired runtime은 optional policy capability를 확인한 뒤 snapshot을 전달하며 수신 host가 hash와 stage/agent를 다시 검증한다.

### 6. Stage 1 리소스·진단 계약

- 실행 host, scope, project, provider, source identity가 분리되는 `AgentResourceDescriptor` 계약을 추가했다.
- selector 결과는 `resolved` / `missing` / `unverifiable` / `ambiguous` / `invalid`와 근거 descriptor를 함께 갖는다.
- cycle, access, 동시에 실행 가능한 stage의 exact/uncertain write claim, selector scope/host/ambiguity, 필수 리소스 상태를 구조화된 diagnostic으로 계산한다.
- Run 시작 후 resource identity·availability·content hash 변화를 비교하며 hash drift는 blocker와 decision-gate remediation으로 반환한다.
- DB v31에 additive `orchestration_run_resource_snapshots`를 추가했다. v2 Run의 모든 binding은 Run 생성 transaction 안에서 정확히 한 번 snapshot되어야 한다.
- snapshot은 immutable이며 Task 생성 이후 첫 snapshot 주입을 거부한다. `resetTasks`에는 보존하고 `resetAll`에서 제거한다.
- Skill/MCP/file 요약은 allowlist 필드만 저장한다. MCP command, URL, 환경값, 원문과 알려진 token 형태는 snapshot에 저장하지 않는다.

주요 파일:

- `src/shared/agent-resource-index.ts`
- `src/shared/orchestration-playbook-diagnostics.ts`
- `src/shared/orchestration-run-resource-snapshot.ts`
- `src/shared/orchestration-run-resource-diagnostics.ts`
- `src/main/runtime/orchestration/db/runs/run-resource-snapshot-store.ts`

### 7. Stage 2 Skill·MCP 연결과 host-owned preflight

- 기존 Skill discovery와 MCP config inspection을 host-owned descriptor inventory로 연결했다.
- Run 생성 preflight는 native, WSL, direct SSH relay에서 실제 실행 host가 inventory를 소유한다. SSH relay capability가 없거나 연결을 증명할 수 없으면 로컬 경로로 대체하지 않고 fail-closed 한다.
- native·WSL·SSH 모두 repo row ID가 아니라 `ProjectHostSetup`의 정식 project ID를 사용한다. folder workspace의 `repo:<id>` 경계도 회귀 테스트로 고정했다.
- 필수 리소스의 missing/invalid와 selector ambiguity는 Run 생성을 차단하고, unverifiable 및 `before-use` 승인은 decision-required로 중단한다. durable decision gate가 아직 없으므로 조용히 실행하지 않는다.
- Run 생성 transaction에서 resource snapshot을 고정하고, worker dispatch 직전에 resource identity, availability, content hash를 다시 검사한다.
- playbook resource reverse reference RPC를 추가했다.
- 설정 UI에서 v1 원본을 보존한 채 v2 사본으로 승격하고, 단계별 access/path claim, Skill·MCP binding, scope/provider/source, required, input을 편집할 수 있다.
- picker는 선택한 native/paired runtime이 소유한 전역 또는 등록 프로젝트 inventory만 검색하며 raw Skill/MCP 원문이나 secret을 renderer로 보내지 않는다. 느린 응답에는 지연 loading을 표시하고 stale 요청을 취소한다.
- unreadable v1/v2 playbook과 assignment 정리 경로를 분리했다.

주요 파일:

- `src/main/runtime/rpc/methods/orchestration-run-resource-preparation.ts`
- `src/main/runtime/rpc/methods/orchestration-worker-resource-fence.ts`
- `src/main/runtime/rpc/methods/orchestration-resource-picker-method.ts`
- `src/main/agent-resources/native-orchestration-resource-inventory.ts`
- `src/main/agent-resources/wsl-orchestration-resource-inventory.ts`
- `src/main/agent-resources/ssh-orchestration-resource-inventory.ts`
- `src/relay/orchestration-resource-preflight-handler.ts`
- `src/renderer/src/components/settings/OrchestrationPlaybookEditor.tsx`
- `src/renderer/src/components/settings/OrchestrationStageResources.tsx`
- `src/renderer/src/components/settings/OrchestrationResourcePicker.tsx`

## 사용자 기능 구현이 남은 다음 범위

정본 계획은 `ORCHESTRATION_RESOURCE_WORKFLOW_PLAN.md`다. Stage 0·1과 Stage 2의 실행 preflight·기본 편집기는 구현했지만 아래 사용자 기능은 아직 남아 있다.

1. Stage 2 마무리
   - WSL과 direct SSH 프로젝트의 picker 목록 조회. 현재 Run preflight는 지원하지만 편집기 picker는 `unverifiable`로 표시한다.
   - 프로젝트에 없는 Skill 복사 preview와 provenance 기반 설치 안내
   - fixed-host paired runtime preflight. 현재 편집기에서 새 fixed-host 선택을 비활성화하고 기존 binding은 Run을 fail-closed 한다.
   - `before-use` durable decision gate와 승인 UI. 현재 새 선택을 비활성화하고 기존 binding은 `resource_preflight_decision_required`로 중단한다.
   - shared diagnostics의 blocker/warning/info를 저장·활성화 전에 보여주는 panel
2. 실행 관제 화면
   - agent 상태, 현재 stage, 마지막 구조화 메시지
   - 경과 시간과 token 정보
   - 중단, 재시도, Codex 이관
   - 같은 stage 또는 task 계보 결과 비교
3. Agent Resources 통합 검색
   - Orca 등록 프로젝트와 등록 실행 host의 전역 리소스만 검색
   - 종류·프로젝트·host·agent 필터
   - 전역/프로젝트 비교와 playbook 참조 역추적
   - Orca 편집기로 저장한 변경 이력과 복구
4. 규칙 충돌 감지 UI
   - 전역과 프로젝트 규칙 충돌
   - 현재 구현된 shared diagnostic을 플레이북 편집·활성화·실행 UI에 연결
   - glob·디렉터리 overlap decision gate
   - backend에서 계산한 host-owned Skill·MCP missing/invalid 판정을 편집기와 관제 화면에 표시

### 권장 구현 순서

1. WSL·direct SSH picker와 프로젝트 복사·설치 preview를 구현한다.
2. fixed-host paired preflight와 durable decision gate를 구현한다.
3. diagnostics panel을 저장·활성화·실행 오류 흐름에 연결한다.
4. resource inventory/search/history와 실행 관제 화면을 구현한다.
5. UI 단계마다 실제 Electron 흐름을 검증한다.

## 검증 상태

이 체크포인트에서 확인한 결과:

- Stage 0 orchestration/resource 회귀: 111 files / 1,095 tests passed
- Unix socket CLI 통합 회귀: 3 files / 37 tests passed
- Stage 0 최종 `pnpm typecheck`, 대상 `oxlint`, bundled guide 검증, max-lines ratchet, `git diff --check`: 통과
- Stage 1 신규 계약·DB 회귀: 5 files / 19 tests passed
- Stage 1 광범위 회귀: 일반 범위 162 files / 1,530 tests passed, 격리된 Unix socket/CLI 재실행 3 files / 37 tests passed
- Stage 1 전체 `pnpm typecheck`, 대상 `oxlint`, bundled guide 검증, max-lines ratchet, `git diff --check`: 통과
- Stage 2 Skill·MCP inventory/preflight/editor 회귀: 32 files / 140 tests passed
- Stage 2 최종 `pnpm run typecheck`, 전체 `oxlint`, `pnpm run build:electron-vite`, bundled guide, max-lines ratchet, localization catalog/extraction/coverage, 문서 format, `git diff --check`: 통과
- 현재 셸은 Node 22라 package의 Node 24 engine 경고가 출력됐지만 위 명령은 모두 성공했다.
- 이번 Stage 2 세션에서는 외부 모델 리뷰를 실행하지 않고 자체 리뷰로 project ID 혼동, 허용되지 않은 기본 template 변수, 입력 focus remount, fixed-host와 before-use의 미구현 동작 노출을 찾아 수정했다.
- `$electron` Skill이 현재 세션의 제공 Skill 목록에 없어 새 Stage 2 UI의 Playwright CDP 실제 화면 검증은 수행하지 못했다. renderer interaction test와 production renderer build로 대체 검증했으며 실제 Electron 흐름은 다음 세션의 필수 확인 항목이다.

- 렌더러 전체: 2,957 files passed, 1 skipped / 24,779 tests passed, 5 skipped
- 배경화면 최종 대상 테스트: 7 files / 83 tests passed
- Claude 최종 관련 범위: 1,164 files / 9,969 tests passed
- `pnpm typecheck`: 통과
- `pnpm run build:electron-vite`: 최종 변경 후 통과
- `pnpm build`: 배경화면 최종 미세 조정 전 전체 desktop/native build 통과
- `oxfmt --check`: 통과
- 대상 `oxlint`: 통과
- `git diff --check`: 통과
- Playwright CDP 실제 Electron 확인:
  - native shell 배경 로드
  - left/card/right/status surface alpha 0.92
  - active tab은 0.06 overlay
  - xterm nested surface는 transparent
  - 모든 주요 surface의 backdrop-filter는 none
  - native-shell class 제거 시 웹 표면은 opaque, 배경 이미지는 none

빌드에서 보인 기존 경고:

- CSS optimizer의 `::highlight(...)` 인식 경고 2건
- SSH 모듈의 dynamic/static import chunk 경고
- 전체 build 중 `/usr/local/bin/orca-dev` symlink 권한 안내
- macOS Swift의 `CGWindowListCreateImage` deprecation 경고

이 경고들은 이번 배경화면 변경으로 새로 발생한 실패가 아니다.

## Claude 리뷰 기록

아래는 이전 배경화면 작업의 과거 기록이다. 이번 Stage 2 작업에는 새 Claude 리뷰를 요청하지 않았다.

- 배경화면 1차 리뷰: REQUEST_CHANGES
  - 중첩 알파, 웹 로딩, 이미지 디코딩 크기, 상시 blur, 인접 테스트 회귀를 지적했다.
- 수정 후 재리뷰: REQUEST_CHANGES
  - 탭 부모/자식 중첩 알파와 웹 셸 반투명 규칙 잔여를 지적했다.
- 최종 재확인: APPROVE
  - BLOCKER/HIGH 잔여 없음.
  - 92% 표면, native/web 분리, custom sidebar opacity 분리, STYLEGUIDE와 테스트 수정을 확인했다.
- 최종 승인 후 Claude가 언급한 Settings sidebar 중첩 surface도 추가로 제거했다.
  - 이 마지막 2-line 구조 변경은 로컬 83 tests, typecheck, build:electron-vite로 다시 검증했다.

## 알려진 잔여 위험과 선택 사항

1. 배경 이미지 저작권·상표
   - 현재 이미지는 Berserk 팬아트와 로고를 포함한다.
   - 개인 포크 로컬 사용과 재배포는 별개다.
   - 공개 배포, 업스트림 PR, 공개 스크린샷 전에 사용 권한을 확인하거나 재배포 가능한 이미지로 교체한다.
2. 라이트 테마의 작은 muted text
   - 이미지의 가장 어두운 구간에서는 12px muted text 대비가 보수적 WCAG AA 4.5:1보다 낮아질 수 있다.
   - 현재 주요 텍스트 가독성은 실제 화면에서 확인했지만, 공개 제품 수준이면 wallpaper surface 전용 muted foreground token 또는 사용자 조절 opacity를 추가 검토한다.
3. 배경 설정 UI
   - 현재는 고정 기본 이미지와 코드 토큰이다.
   - 사용자가 배경 켜기/끄기, 이미지 변경, 표면 불투명도를 설정하는 UI는 아직 없다.
4. 웹 active tab
   - 웹은 원래와 같은 불투명 card와 foreground/indicator를 유지하지만 native의 6% overlay는 적용하지 않는다.
5. 현재 작업 트리
   - 커밋하지 않았다.
   - 사용자 및 병행 작업 변경이 섞여 있다.
   - 특히 MCP secret masking 변경과 대규모 orchestration runtime 변경을 보존한다.
   - `mobile/packages/expo-two-way-audio/android/.gradle/`은 관련 없는 generated untracked 디렉터리다. 임의 삭제하거나 stage하지 않는다.

## 실행 및 재검증 명령

Node 24 경로를 먼저 사용한다.

```bash
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/bin:/bin:$PATH"
pnpm dev
```

Command Line Tools와 native dependency는 현재 이 checkout에서 build가 통과한 상태다. 새 환경에서 다시 `node-pty` 오류가 발생하면 `Ignored build scripts`를 원인으로 단정하지 말고 먼저 `xcode-select -p`로 Command Line Tools를 확인한다.

빠른 회귀 검증:

```bash
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/bin:/bin:$PATH"
pnpm exec vitest run --config config/vitest.config.ts \
  src/shared/constants.test.ts \
  src/renderer/src/assets/wallpaper-surface-style.test.ts \
  src/renderer/src/assets/terminal-translucent-background.test.ts \
  src/renderer/src/components/tab-bar/drop-indicator.test.ts \
  src/renderer/src/lib/left-sidebar-appearance.test.ts \
  src/renderer/src/components/terminal-pane/terminal-appearance.test.ts \
  src/renderer/src/components/settings/SettingsSidebar.test.tsx
pnpm typecheck
pnpm run build:electron-vite
git diff --check
```

전체 회귀 검증:

```bash
pnpm exec vitest run --config config/vitest.config.ts src/renderer/src
pnpm build
```

현재 `pnpm dev` 인스턴스와 CDP 9452, Vite 5173 프로세스가 남아 있을 수 있으므로 다음 세션은 PID를 가정하지 말고 `lsof`로 현재 상태를 확인한다.

## 완료 판단 기준

다음 세션은 녹색 테스트만으로 완료라고 판단하지 않는다.

- 플레이북을 실제로 생성·수정·저장·재로드할 수 있어야 한다.
- 전역/프로젝트/명시 실행 우선순위와 적용 근거가 실행 전에 보여야 한다.
- 등록 프로젝트와 실제 실행 host 경계가 로컬, folder workspace, WSL, SSH에서 유지되어야 한다.
- 연결 끊김은 `확인 불가(unverifiable)`이며 실패나 종료로 바꾸지 않는다.
- secret은 검색 결과, snapshot, prompt, log에 노출되지 않아야 한다.
- 새 관제 동작은 실제 worker 상태와 구조화 메시지를 근거로 표시해야 한다.
- Electron 실제 사용자 흐름과 웹 fallback을 둘 다 검증해야 한다.
