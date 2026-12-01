# 사용자 여정 검수표 (2026-12-01)

모두 가상 일기를 사용했다. 별도 설명이 없는 `PASS`는 **Windows의 데스크톱 Chromium 자동 테스트** 결과다. 토스 앱이나 실제 휴대폰에서 통과했다는 뜻이 아니다.

테스트 파일 이름의 앞부분은 `tests/e2e/`를 생략했다.

## 화면별 결과

| 여정 | 상태 | 근거 | 확인하지 않은 것 |
|---|---|---|---|
| 첫 방문·재방문·새 달 | **PASS** (검수용 주소) | `snowflake-service`: 첫 방문, 재방문, 새 달, 1월 미리보기 없음 | 계정별 방문 기록 |
| 홈 0·1·3·8·14·15·17일 | **PASS** | `snowflake-service` | 실기기 |
| 홈의 작품↔달력 전환, 날짜 선택 | **PASS** | `snowflake-journey`, `integration` | 여러 달의 실제 데이터, 스크롤 위치 |
| 오늘 작성 | **PASS** | `snowflake-journey` | 서버 저장 |
| 어제 작성 | **PASS** | `snowflake-journey`: 날짜를 바꿔도 본문 유지, 어제 날짜로 저장 | — |
| 서로 다른 유형의 질문 2개 | **PASS** (로직) | `tests/logic.mjs` | 모든 질문의 화면 표시 |
| 빈 본문 저장 방지 | **PASS** | `snowflake-journey` | — |
| 저장 실패 시 초안 유지, 완료 화면·모션 없음 | **PASS** (`sessionStorage` 오류) | `snowflake-journey`, `snowflake-motion` | 실제 네트워크 오류, 중복 누름 |
| 작성 취소 확인, 제목만 쓴 경우 포함 | **PASS** | `snowflake-journey` | 토스 기본 뒤로가기 |
| 앱 종료 후 초안 복원 | **NOT_RUN** | 기능과 보관 정책 없음 | — |
| 0→1, 새 날짜, 같은 날 추가 | **PASS** | `snowflake-motion`, `snowflake-service`, `.ait` 스모크 | — |
| 정식 목표 달성 | **BLOCKED** | 12월 목표 미정 | 14→15일 검수용 연출만 **PASS** |
| 일기 수정 | **PASS** | `snowflake-journey` | 화면에서의 여러 기기 충돌 |
| 같은 날 일기 중 하나 삭제 | **PASS** | `snowflake-journey`: 일수 유지, 해당 안내 문구 | — |
| 그날의 마지막 일기 삭제 | **PASS** | `snowflake-journey`: 하루 감소, 해당 안내 문구 | — |
| 마음 추가·수정·삭제 | **PASS** | `integration`, `tests/logic.mjs` | 서버 저장 |
| 마음 저장 실패 시 내용 유지 | **PASS** | `integration` | — |
| 기록 목록·검색·기간과 마음 필터·복귀 | **PASS** | `archive-e` | 서버에서 나눠 조회 |
| 꺼내보기 9편 잠금, 10편 해제 | **PASS** | `snowflake-service`, `tests/logic.mjs` | — |
| 9편·0편으로 줄어도 해제 유지 | **PASS** | `snowflake-journey` | — |
| 연속으로 같은 일기를 피해서 추첨 | **PASS** | `rediscover-motion`, `tests/logic.mjs` | — |
| 도감 2열 배치와 잠긴 달 | **PASS** | `collection-geometry`, `snowflake-service` | 여러 해의 기록 |
| 월 상세 → 그달의 기록 → 복귀 | **PASS** | `snowflake-service` | — |
| 과거 달의 일기 수정·삭제 후 갱신 | **NOT_RUN** | 12월에서만 확인 | 12월 외에는 실제 작품도 없음 |
| 00:00·03:00 날짜 경계, 12월 31일→1월 1일 | **PASS** (로직) | `tests/logic.mjs` | 설정 화면에서 변경 |
| 작성 중 날짜가 바뀌어도 선택한 날짜 유지 | **NOT_RUN** | 관련 코드만 확인 | 화면 테스트 |
| 앱·OS의 움직임 줄이기 | **PASS** | `snowflake-service`, `.ait` 스모크 | 실기기 설정 |
| 모든 일기 삭제의 3단계 확인 | **PASS** | `snowflake-journey`: 문구가 다르면 진행 불가, 마지막 단계 전에는 삭제되지 않음 | — |
| 서비스의 모든 데이터 삭제·탈퇴 | **NOT_RUN** | 기능 없음 | 서버·백업 파기 |
| 로그인, 계정 전환, 새 기기 복원 | **NOT_RUN** (앱 화면) | 화면 미연결 | 어댑터의 계정 전환·새 기기 조회는 에뮬레이터에서만 **PASS** |

## 공통 상태와 접근성

| 항목 | 상태 | 근거·한계 |
|---|---|---|
| 320·390·430px에서 가로 넘침 없음 | **PASS** (주요 화면) | 모든 화면과 상태를 조합해 확인한 것은 아님 |
| 글자 200% | 일부 **PASS** | 320px의 마음 관리 메뉴만 확인 |
| 터치 영역 48px, 포커스 표시 | 일부 **PASS** | 정해진 공통 요소만 측정 |
| 작품 키보드 확대 | **PASS** | `+`, `0` 키 |
| 색상 대비, 기본 팝업 사용 금지 | **PASS** | 정적 검사 |
| 화면 로딩·네트워크 오류·재로그인 | **NOT_RUN** | 서버 연결 전이라 화면 상태가 없음 |
| VoiceOver·TalkBack | **NOT_RUN** | 실제 보조기술 필요 |
| iOS·Android 토스 WebView | **NOT_RUN** | QR 실기기 검수 필요 |
| 안전 영역, 화면 키보드, 앱 전환, 회전 | **NOT_RUN** | 실기기 필요 |
| 오프라인, 폰트를 불러오지 못한 상태 | **NOT_RUN** | 별도 검수 필요 |

## 다시 실행하기

```bash
npm install
npm run check
node scripts/prepare-review.mjs
npm run test:e2e
```

여정 테스트만 실행하려면 `npx playwright test --project=snowflake snowflake-journey`를 사용한다.
