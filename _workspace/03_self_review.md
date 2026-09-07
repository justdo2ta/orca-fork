# 에이전트 팀 구현 1차 검토

2026-09-07. 범위: 팀 정의·저장·적용 범위·호출·추천·RPC 계약. 실행 엔진과 Electron 화면은 별도 담당이 검증한다.

## 검토 결과

다음 문제를 발견하여 구현 담당에게 전달했고 수정 후 회귀 테스트가 통과했다.

| 문제 | 수정 및 확인 |
| --- | --- |
| 읽기 RPC `teamShowV3`가 실행 상태를 전진시키며 새 작업자를 실행할 수 있었음 | 조회는 저장 상태만 읽는다. 재개는 `teamResumeV3` mutation으로 분리했으며 계약 버전 fence를 적용한다. 계약 없는 조회가 실행 메서드를 호출하지 않는지 실제 Dispatcher로 검증했다. |
| 추천 request key를 다른 요청에 재사용해도 이전 실행을 그대로 반환했음 | start/recommend/followup 키 공간 분리와 추천 요청 payload hash 비교를 적용했다. 동일 요청 재전송·동시 요청은 기존 실행을 반환하고 변경 요청은 거절한다. |
| 호출 문구를 설명하는 질문을 실행 요청으로 해석했음 | 방법 설명과 간접 인용 질문을 제외한다. `백엔드 QA팀 검수 방법을 설명해줘`, `백엔드 QA팀에게 검수 진행해 라고 입력하면 되나요?` 음성 테스트가 통과했다. |

직접 팀 선택은 자연어 휴리스틱 없이 명시한 팀을 사용한다. 같은 별칭을 가진 팀이 여러 개면 후보를 반환하고 임의 선택하지 않는다.

## 검증한 계약

- DB 저장은 revision CAS를 적용하고 충돌 후 트랜잭션을 되돌린다. 이후 정상 저장이 가능하다.
- 삭제도 revision CAS를 적용한다. 팀 수정·삭제 뒤에도 기존 실행의 이름·직책·담당 AI·원문 메시지 식별자는 유지된다.
- 실행 요청 중복은 SQLite UNIQUE와 서비스의 caller별 request key로 제한한다.
- 세션 허용·제외가 프로젝트보다, 프로젝트가 전체보다 우선한다. 같은 pane ID라도 workspace가 다르면 세션 바인딩을 공유하지 않는다.
- 폴더 workspace의 프로젝트 식별자를 보존하며 존재하지 않는 프로젝트와 잘못된 세션은 실행 전에 거절한다.
- 추가 질문은 실제 완료한 팀원만 대상으로 하고 현재 적용 범위를 다시 확인한다.
- 재개도 현재 적용 범위를 확인한다. 중지를 요청한 작업은 재개하지 않는다. 기존 실행 ID와 시작 당시 팀 snapshot을 보존한다.
- AI 추천이 name/purpose/bindings를 바꾸어도 저장 초안에는 사용자의 값이 유지된다. 잘못된 AI JSON은 편집 초안을 버리지 않는 복구 가능한 오류로 반환한다.
- 모든 팀 mutation은 계약 버전 없이 실행되지 않는다. 팀 저장의 receipt replay는 팀을 중복 생성하지 않으며 같은 mutation ID의 변경 payload는 거절한다.
- 구버전 호스트의 신규 RPC 미지원은 `method_not_found`로 명시된다. 신규 팀 테이블은 기존 v31 DB를 열 때 추가되며 기존 Task가 유지된다.

## 실행한 검증

```sh
pnpm exec vitest run --config config/vitest.config.ts src/main/agent-teams/team-repository.test.ts src/main/agent-teams/team-service.test.ts src/main/agent-teams/team-invocation-service.test.ts src/main/runtime/rpc/methods/agent-teams.test.ts
pnpm exec oxlint src/main/agent-teams/team-repository.test.ts src/main/agent-teams/team-service.test.ts src/main/agent-teams/team-invocation-service.test.ts src/main/runtime/rpc/methods/agent-teams.test.ts
```

4개 파일 51개 테스트 통과. 해당 테스트 파일 oxlint 통과. 세션 mock을 실제 런타임의 예외 동작과 일치시킨 후 서비스 15개를 다시 실행해 통과했다.

## 검증 범위와 남은 확인

- 이 검토는 실제 SQLite·실제 RPC Dispatcher와 모의 실행 서비스로 검증했다. 실제 Codex/Claude/Grok 호출·인증·과금·원격 호스트·Electron 렌더링의 성공을 증명하지 않는다.
- 추천 모델에 설치된 AI 목록을 전달하지만, 반환된 제공자를 설치 목록과 대조하는 검증은 이 시점에 없다. 미설치 추천은 UI에서 사용 불가 상태와 대안을 명확히 표시해야 한다.
- 자연어 호출은 제한된 명시적 패턴을 인식한다. 모든 문장의 의도를 판별한다고 안내하면 안 된다. 항상 팀 선택 버튼을 제공한다.
- 기존 작업 폴더에 있던 다른 미커밋 변경은 이 검토의 수정 대상에 포함하지 않았다.

## 통합 검증 갱신

- 영문 복사 문구의 `carry out` 호출, 한국어 별칭, 간접 설명·부정문의 비호출을 추가 검증했다.
- 누락된 추천 memberId는 run/execution/index에서 결정적으로 생성하여 반복 조회와 복원에서 유지한다.
- 팀 목록은 설정에서는 전체를, 세션에서는 검증된 적용 범위의 팀만 반환한다. 잘못된 세션에서 전체 목록으로 되돌아가지 않는다.
- 실제 폴더 workspace projection을 사용한 범위 테스트를 추가했다. 같은 projectGroup의 서로 다른 폴더도 별도로 적용한다.
- 최종 백엔드·기존 계약 회귀는 **10개 파일 105개**, UI 회귀는 **10개 파일 50개** 통과했다.
- 별도 Electron 프로필에서 Playwright CDP로 팀 생성·가상 이름/직책 편집·범위 선택·저장·재편집·저장 후 요청 폼·일반 터미널 팀 목록을 확인했다.
- node/web 타입 검사와 변경 파일 lint가 통과했다. 실제 AI 제공자와 원격 호스트 검증 제한은 `02_impl_summary.md`에 기록했다.
