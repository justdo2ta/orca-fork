# 홈 대화 UI 수정 검토

- 작업 위치: `/Users/ihanju/orca-fork` 프로젝트 루트.
- 검토 범위: `ConversationSidebarEntry.tsx`, `SidebarNav.tsx`, `TitlebarLeftControls.tsx`, `ConversationMessage.tsx`, `ConversationHome.tsx`, 한국어·영어 메뉴 문구.
- 판정: 요청한 두 UI 변경에서 수정이 필요한 명백한 결함을 발견하지 못했다.

## 사이드바 접근

- `AI 대화` / `AI Chat`가 Orca Mobile 바로 아래에 항상 표시된다. Orca Mobile을 숨겨도 대화 메뉴는 유지된다.
- 클릭 시 기존 작업 공간 해제와 terminal 화면 전환을 사용한다. 대화 컴포넌트의 기존 유지 구조를 변경하지 않아 작성 중인 질문 보존 동작을 유지한다.
- 현재 화면 표시는 작업 공간·생성 화면 상태를 함께 확인하며 `aria-current`와 `data-current`를 제공한다.
- 기존 상단 집 아이콘을 제거했고, 사이드바의 기존 크기·간격·색상 토큰을 사용한다.

## 대화 구분과 본문

- 사용자 메시지는 오른쪽, AI 응답은 왼쪽이며 작성자 이름과 서로 다른 말풍선 배경으로 구분한다.
- 사용자 입력은 원문 줄바꿈을 보존한다. AI 응답은 기존 Markdown 렌더러와 HTTP(S) 링크 처리, HTML 정제 동작을 유지한다.
- 말풍선 최대 너비 85%, `min-w-0`, 긴 문자열 줄바꿈을 적용한다. 기존 Markdown의 코드·표 수평 스크롤을 유지하여 긴 콘텐츠가 바깥 레이아웃을 늘리는 것을 방지한다.
- 새로 만든 색상 값 없이 기존 밝은·어두운 테마 토큰을 사용한다.

## 확인된 검증과 범위

- SidebarNav 테스트 29개 통과: 프로젝트 없는 메뉴 이동과 Orca Mobile 숨김 시 현재 메뉴 유지 포함.
- 사이드바 변경 파일 scoped oxlint와 oxfmt 통과.
- 번역 카탈로그 및 정적 추출 검증 통과.
- 이 검토는 코드 검토 결과이며, Electron 화면·좌우 배치·밝은/어두운 테마 확인은 별도로 실행 중인 E2E 결과를 기준으로 판단한다.
- 백엔드·SSH 실행·프로젝트 읽기·저장 계약은 이번 UI 변경 범위에 포함되지 않는다.

## 최종 통합 검증

- 대화 및 사이드바 단위 테스트 41개 통과, Web 타입 검사·변경 파일 lint·빌드 통과.
- 루트 Electron Playwright/CDP E2E 2개 통과: 모바일 아래 메뉴 위치, 메뉴 이동, 질문/답변의 실제 좌우 위치와 서로 다른 말풍선 배경, 대화 기록·프로젝트 질문·온보딩 회귀.
- 밝은·어두운 테마 스크린샷을 직접 확인했다. `_workspace/chat-ui-refinement/conversation-bubbles-light.png`, `conversation-bubbles-dark.png`.
- 모든 제품 변경은 `/Users/ihanju/orca-fork` 루트에서 수행했다.
