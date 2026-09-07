# 일반 대화 기능 루트 반영

사용자의 루트 디렉터리 실행 요청에 따라 dovekie 작업 폴더의 일반 대화 기능을 `/Users/ihanju/orca-fork`에 반영했다.

- 기존 수정사항을 기준으로 57개 기능 파일을 3-way 병합/추가했다. Git 인덱스와 커밋은 변경하지 않았다.
- 기존 runtime/preload/protocol의 모든 줄과 번역 값을 보존했음을 검사했다.
- Landing의 기존 wallpaper surface 수정은 새 대화 화면의 패널 배경 및 여백으로 유지했다.
- 루트 Node/CLI/Web 타입 검사, 관련 단위 테스트 88개, Electron E2E 2개, electron-vite 빌드, 변경 범위 lint와 diff 공백 검사 통과.
- 현재 실행 중인 개발 앱에는 renderer HMR만 반영된 상태를 CDP로 확인했다. 새 main/preload IPC를 사용하려면 개발 앱과 개발 서버를 종료한 뒤 이 루트에서 `pnpm dev`로 재실행한다.

원본 백업과 병합 명세: `/var/folders/b9/nqqv6wjj4fl5_k_wvx8gzx880000gn/T/orca-root-conversation-ofo3cung`
