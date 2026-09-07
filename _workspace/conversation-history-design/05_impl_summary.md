# 대화 기록 사이드바 구현 결과

작업 위치: `/Users/ihanju/orca-fork` 프로젝트 루트.

## 사용 흐름

왼쪽 `Orca Mobile` 아래 `AI 대화`를 누르면 `대화` 탭에 새 대화 버튼, 검색창, 세션 제목 목록이 표시된다. 제목을 누르면 기존 메시지와 해당 세션의 Agent·모델·에포트·프로젝트가 복원된다. 본문 상단에는 선택한 제목을 표시한다.

- 최근 활동 순서 및 오늘/어제/최근 7일/이전 그룹.
- 제목·프로젝트명 검색, 현재 선택, 응답 중·실패·중단·상태 확인 불가 표시.
- 세션별 작성 중인 질문과 미전송 새 대화의 설정을 메모리에 보존.
- 대화/프로젝트 전환 및 사이드바 재마운트 시 검색어·스크롤 위치 보존.
- 응답 중 다른 대화 탐색 가능. 화면 이동은 실행 중인 응답을 취소하지 않는다.
- 마지막 선택 ID를 프로필·호스트·페어링별로 저장하고 새로고침 시 복원.

## 주요 변경

- `ConversationProvider`: Sidebar/Home 공통 상태, 탐색, 호스트별 목록 표시 상태.
- `use-conversation`, `conversation-controller`, `conversation-controller-state`: 초안·선택·목록 갱신·재시도 및 비동기 응답 경계.
- `ConversationSessionList`, `ConversationSessionRow`, `conversation-history-groups`: 목록·검색·그룹·상태 UI.
- `ConversationSidebarPanels`, sidebar: 기존 프로젝트 목록과 탭 전환.
- `ConversationHome`, `Landing`, `AppWorkspaceShell`: 상단 선택기 제거 및 공통 상태 연결. 터미널의 기존 마운트 조건 유지.
- `conversation-client`: 이전 페어링의 요청이 새 연결로 전송되지 않도록 요청 시 기대 revision 전달.

기존 conversation API 및 저장 데이터를 사용한다. 미전송 초안과 목록 검색어는 앱 실행 중에 보존하며 앱 재시작 후 복구를 보장하지 않는다. 이름 변경·삭제·고정·본문 검색·페이지네이션은 후속 범위다.

## 검증

- 관련 renderer 단위/컴포넌트 테스트: 9개 파일, 66개 통과.
- `pnpm run typecheck:web`: 통과.
- 변경 범위 oxlint 및 `git diff --check`: 통과.
- `electron-vite build --mode e2e`: 통과.
- 실제 Electron E2E 최종 결과와 화면: `06_self_review.md` 참조.

Electron 검증은 테스트용 Agent CLI로 실제 IPC·파일 저장·화면 전환을 확인한다. 실제 유료 모델 응답 품질 및 실제 SSH 서버 연결 검증은 수행하지 않았다.
