# 일반 프로젝트 세션의 저장된 팀 호출

## 구현 계획

- 사용자 요청: `QA 백엔드 팀에게 QA 진행해줘`를 일반 프로젝트 에이전트 세션에서 처리한다.
- 기존 `AgentTeamService`의 팀 조회·범위 검사·실행·결과 저장을 CLI에 연결한다.
- 현재 터미널의 검증된 식별자에서 프로젝트/세션 문맥을 얻는다. 포커스나 로컬 cwd로 대체하지 않는다.
- 팀 이름이 겹치면 선택을 요청한다. 재시도에는 동일 요청키를 사용한다.
- 기존 orchestration 스킬의 발견 설명과 바이너리 내 가이드를 갱신한다.
- 터미널 키 입력을 가로채지 않는다. 원래 설계 `03_feature_spec.md:91`의 도구/스킬 호출 방식을 따른다.

## 위키 query

질문: 일반 세션의 자연어 요청을 저장된 팀 실행에 연결하는 책임은 어디에 있는가?

`/Users/ihanju/llm-wiki-karpathy/wiki/concepts/Agent Patterns.md`의 Routing 및
Workflow/Agent 구분과 `wiki/concepts/agentic-coding-harness/index.md`의 스킬 호출
구조를 참고했다. 자연어 의도는 에이전트와 스킬이 연결하고, 실행은 기존 코드에
정의된 팀 workflow를 재사용한다. Orca 전용 RPC와 CLI 계약은 위키 미수록이며
현재 저장소 코드로 확인했다. 작업 범위를 유지하기 위해 외부 위키는 수정하지 않았다.

## 적용 조건

새 CLI/런타임 빌드와 해당 에이전트의 갱신된 orchestration 스킬이 필요하다.
기존 에이전트가 시작 시 스킬 목록을 고정했다면 새 세션에서 적용한다.
실제 공급자 실행과 원격 SSH 동작은 모의 테스트만으로 검증했다고 주장하지 않는다.

## 구현 및 검토 결과

- `orchestration team-list/team-resolve/team-start/team-runs/team-show` 추가.
- 현재 세션 capability/터미널 확인 후 기존 Team RPC를 호출한다.
- 실행 전 팀 해석, 요청키 및 RPC 재시도 식별자 보존, 다른 세션 결과 차단.
- 발견 스킬, 내장 가이드, 번들 manifest 갱신. 독립 검토의 DAG 안내 충돌을 수정했다.
- Settings 설치 소스가 upstream이므로 포크 변경은 루트에서
  `npx skills add . --skill orchestration --global`로 대상 에이전트를 선택해 설치한다.
- 관련 테스트 141개 통과: CLI/전송/등록 31, 요청 해석/스킬 75, Service/범위/RPC 35.
- CLI 타입 검사, CLI 빌드, 변경 파일 lint, 가이드 생성물 검증 통과.
- 실제 `orca-dev`에서 저장된 `백엔드 QA팀` 조회와
  `백엔드 QA팀에게 QA 진행해줘`의 matched 응답 확인. QA 실행 자체는 시작하지 않았다.
