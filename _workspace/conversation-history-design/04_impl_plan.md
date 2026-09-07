# 대화 기록 사이드바 구현 계획

- 작업 위치: `/Users/ihanju/orca-fork` 프로젝트 루트. 기존 변경을 보존한다.
- 승인된 범위: `03_feature_spec.md`의 대화/프로젝트 탭, 제목 목록, 검색, 날짜 그룹, 선택 복원.
- 공통 `ConversationProvider`를 workspace shell 안에 두고 Sidebar와 Home에 동일 controller를 제공한다. 터미널의 기존 마운트 조건은 유지한다.
- controller는 프로필/호스트/페어링별 세션 선택과 초안을 관리한다. 기존 list/get/create/send/stop API를 재사용한다.
- 목록은 제목·프로젝트명 검색, 날짜 그룹, 선택 및 실행 상태를 표시한다. 상단 기록 선택기는 현재 세션 제목으로 교체한다.
- 실제 Electron E2E에서 세션 전환, 초안/옵션 복원, 검색 유지, 진행 중 전환, 새로고침 복원, 폴더 프로젝트 왕복을 검증한다.
- 관련 renderer 테스트, 타입 검사, scoped lint, E2E용 빌드 및 Playwright CDP 화면 검사를 수행한다.

새 API·DB 변경 및 이름 변경·삭제·고정·본문 검색은 이 작업에 포함하지 않는다.
