# 공개 업데이트 승인 근거 (2026-12-12)

`docs/launch/app-registration.draft.json`의 `releaseEvidence`와 `update-rollout-2026-12-12.json`의 근거를 모은 문서다.
근거가 없는 항목은 `false`로 둔다. 에뮬레이터·CI 통과는 실기기 확인으로 적지 않는다.

## 1. 근거가 확인된 항목

| 항목 | 근거 | 한계 |
|---|---|---|
| `firebaseOrSupabaseAuthAndRulesVerified` | 배포된 Firestore 규칙이 저장소 `backend/firebase/firestore.rules`와 같음(2026-12-12 Rules API로 읽어 비교). 로그인 없는 Firestore 읽기와 `diaryApi`·`reminderApi` 호출은 403. 실기기 토스 로그인은 2026-12-09 확인 | — |
| `crossUserPrivacyTestsPassed` | 에뮬레이터 규칙·API 테스트에서 다른 이용자의 세션, 소유자 위조, 다른 이용자의 검색 커서 거부(`draft-api` DD-12, `archive-search` SRCH-11, `firestore.spec`). 배포 규칙이 테스트한 규칙과 같음 | 실기기 두 계정 교차 확인은 하지 않음(`accountBCrossIsolationVerified=false`) |
| `nonGameDarkThemePolicyReviewed` | 어두운 화면 그대로 제출한 20261212-16이 2026-12-12 앱인토스 첫 검수에서 승인됨 | 토스가 어두운 화면만 따로 판단한 문서는 없음 |
| `nativeNavigationIntegrated` | 토스 내비게이션 바와 `backEvent` 연결(`apps-in-toss.config.ts`, `src/screens/App.tsx`). 같은 구성으로 20261212-16 승인 | 이번 번들의 뒤로가기는 실기기에서 다시 확인 |
| `currentReleaseArtworkApproved` | 12월 눈꽃이 들어간 20261212-16을 운영자가 출시함 | 1월 이후 작품은 미제작. 앱에서도 준비 중으로 표시 |
| `consentAndRetentionLegallyReviewed` | 운영자가 2026-12-12 시행본을 직접 확인(`legalReview`) | 외부 법률 자문 아님. 토스의 분석 데이터 처리 지위와 보관 기간은 미확인 |

## 2. 공개 법률 문서

- 2026-12-12 Vercel `dajeongrok-legal`에 게시. `/terms`, `/privacy`, `/terms-2026-12-10`, `/privacy-2026-12-10`, 첫 화면 모두 HTTP 200이고 `npm run build:legal` 결과와 바이트가 같다.
- 서버 `NOTICE_VERSION`은 소스만 2026-12-12이다. `diaryApi`는 새 번들이 정식 출시된 직후 배포한다.

## 3. 이용 통계

- 공개 고지: 2번 항목.
- 토스의 처리: 수탁으로 적기로 운영자가 결정. 열린 쟁점은 `docs/legal/2026-12-update/open-questions.md` Q1·Q3.
- 처리 근거: `docs/legal/2026-12-update/lawful-basis-memo.md`(정당한 이익, 운영자 자체 판단).
- 검증: 이벤트 허용 목록, 일기·검색어·식별자 미포함, 계정별 중지는 자동 테스트로 확인. 토스 콘솔 도착은 출시 다음 날 확인한다(비공개 번들에서는 이벤트가 쌓이지 않음).
- `diaryApi`를 배포하기 전에는 새 앱도 이벤트를 보내지 않는다(`analyticsAllowed` 응답이 없으면 보내지 않음).

## 4. 기록 알림

- 토스 템플릿 `dajeongrok-diary-reminder` 승인.
- 운영자 기기(안드로이드) 1회 발송: **수신 PASS**, **눌렀을 때 앱 열림 FAIL**(2026-12-12 16:30, 비공개 번들 대상 테스트 발송).
- 운영자 결정: 설정 화면을 포함해 먼저 출시하고, 출시된 앱에서 푸시를 눌러 작성 화면이 열리는지 확인한 뒤 전체 발송을 켠다. 그 전까지 `ops/reminderDispatch=off`, `REMINDER_SENDING_ENABLED=false`.
- **출시 후 확인(2026-12-13 08:00, 출시판 20261213-20, 운영자 계정만 허용):** 대상 1, 토스 접수 1, 푸시 1, 실패 0. 운영자가 기기에서 **수신 PASS, 눌렀을 때 작성 화면 열림 PASS, 저장 PASS**를 확인. 이후 전체 발송을 켰다.

## 5. 실기기 확인 (비공개 번들 20261212-19, main 3f8478b)

운영자가 2026-12-12 안드로이드에서 13개 항목을 확인하고 결과를 알려 줬다.

| 항목 | 결과 |
|---|---|
| 기존 일기·작품 유지, 초안 복원, 저장 후 홈·달력·작품 반영, 수정·삭제·복구, 꺼내보기·검색·도감, 뒤로가기 | PASS (운영자 보고) |
| 알림 시간 변경 후 앱을 다시 열어도 유지 | PASS (운영자 보고) |
| 알림 끄기 | PASS. 서버에서 `enabled=false`, 발송용 식별정보 필드 삭제 확인 |
| 시간 카드 글씨 대비 | PASS |
| 시간 목록을 스크롤하면 너비가 늘어남 | **FAIL → 수정.** 화면 배율 2.75·2.8125에서 재현, 수정 후 변화 없음. 정식 번들은 운영자가 확인 후 출시했으며, 이 항목만 따로 보고받지는 않음 |
| 처리방침 시행일 표시, 문의 접수 | PASS. 서버에 접수 기록 확인 |
| 가장 큰 글자, TalkBack | PASS (운영자 보고) |

### 범위와 한계

- `accountDeletionAndExportTested`: 운영 서버에 실제 탈퇴가 끝까지 처리된 계정이 1개 있고 일기가 남아 있지 않다. 개별 삭제·복구는 실기기 PASS. 전체 삭제는 에뮬레이터 테스트(DEL-02, DD-21, WD-11)만 통과했고 실기기에서는 하지 않았다. 내보내기 기능은 제공하지 않는다.
- `supportChannelReady`: 문의 접수는 실기기 PASS. 답변은 운영자가 Firebase Console에서 쓴다(`docs/backend/in-app-support-2026-12-08.md`). 답변이 앱에 보이는지는 실기기에서 확인하지 않았다(`operatorReplySeenOnDevice=false`).
- `productionFlagsAndNoDemoDataVerified`: 비공개 번들은 운영 설정으로 빌드됐고, 빌드 스크립트의 검수용 코드·가상 날짜·로컬 주소 검사와 `check:secrets`를 통과했다. 정식 번들도 같은 검사를 통과해야 만들어진다.
- 고객문의 이메일은 공개 저장소에 적지 않고 빌드할 때 `AIT_SUPPORT_EMAIL`로 넣는다.
- 이 수정 이후의 코드는 정식 번들로 실기기에서 한 번 더 확인한 뒤 심사를 요청한다.
