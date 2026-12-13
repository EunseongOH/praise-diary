# 다정록 정식 운영 업데이트 — 실행 계획과 진행 기록

- 시작: 2026-12-12 · 브랜치 `feat/update-reminders-analytics-20261212` (PR #82 `feat/public-update-20261212` 위)
- 상태 표기: PASS / FAIL / BLOCKED / NOT_RUN. CI 통과는 토스 실기기 성공이 아니다. 템플릿 승인은 푸시 수신 성공이 아니다. 업로드는 심사 승인이 아니다.

## 단계별 상태

| 단계 | 내용 | 상태 | 근거 / 남은 일 |
|---|---|---|---|
| 0 | 현황 조사(코드, 콘솔 읽기, 규칙, 법령·지침) | PASS | 이 문서와 `docs/legal/2026-12-update/` |
| 1 | 쪽지 개수 규칙(0/1/2/3/5/7/9/11/13/15) | PASS (코드·테스트) | `NOTE_STAGES` 한 표를 SVG·3D·꺼내기 추첨이 같이 사용. `tests/glass-lab/note-stages.test.ts`. 실기기 시각 확인은 단계 6 |
| 2 | 분석 이벤트·UTM | 활성화 PASS / 콘솔 도착 NOT_RUN | 정식 번들 20261213-20에 포함, `diaryApi` 00006 배포 뒤부터 전송. 토스 콘솔에는 다음 날부터 보이므로 2026-12-14 이후 확인 |
| 3 | 알림 백엔드(분할 조회, 병렬 제한, 중복 방지, 발송 전 재확인, 결과 분류, 런타임 스위치) | PASS (단위 테스트 17개) / 배포 PASS (발송 OFF) | 2026-12-12 main a38ff53에서 `firestore:indexes`, `reminderApi`(reminderapi-00001), `diaryReminderDispatch`(00001)만 배포. `REMINDER_SENDING_ENABLED=false`, `ops/reminderDispatch` 없음. 10:00 실행 로그 `reminder_dispatch_disabled`. 무인증 요청 401/403. tossAuth·diaryApi·dailyCleanup·규칙 미변경(규칙은 배포본=저장소) |
| 4 | 1대 실기기 스모크(운영자 계정만) | PASS | 2026-12-12 16:30 비공개 번들: 수신 PASS, 눌러서 열기 FAIL. 2026-12-13 08:00 **출시된 앱**의 실제 발송: 대상 1, 접수 1, 실패 0. 운영자가 수신, 작성 화면 열림, 저장을 확인 |
| 5 | 약관·처리방침 개정 | PASS | 2026-12-12 시행본 게시(Vercel `dajeongrok-legal`), 12-10 시행본 보관. 2026-12-13 `diaryApi` 배포로 `NOTICE_VERSION` 일치. 외부 법률 자문 아님 |
| 6 | 전체 QA, 접근성 | PASS (운영자 보고) / 일부 NOT_RUN | `release-evidence-2026-12-12.md` §5. 실기기 NOT_RUN: 전체 삭제, 문의 답변 표시, 두 계정 교차 |
| 7 | release `.ait` | PASS | main d630448, deploymentId 01a26c65-0ef8-765e-a984-4efc5ccabcb5, SHA-256 704e608191b21f56627d355d4ec3163467a425c8f8f80793c8e9b92469331759 |
| 8 | 업로드·테스트·심사 | PASS | 20261213-20 업로드, 심사 요청은 운영자가 콘솔에서 진행, 승인 확인 |
| 9 | 출시 전환·자동 발송 | PASS | 2026-12-13 07:53 출시. 08:59 `ops/reminderDispatch`=`all`, `REMINDER_SENDING_ENABLED=true`(diaryReminderDispatch 00005) |

## 알림: 두 개의 스위치

| 스위치 | 위치 | 기본값 | 용도 |
|---|---|---|---|
| 앱 화면 노출 | 빌드 시 `reminderFeature`(rollout JSON) | release: 승인 전 OFF | 설정의 알림 메뉴를 보일지 |
| 자동 발송 1 (배포) | Functions 파라미터 `REMINDER_SENDING_ENABLED` | `false` | 스케줄러가 아예 일하지 않게 |
| 자동 발송 2 (런타임, **킬 스위치**) | Firestore `ops/reminderDispatch` | 문서 없음 = off | 재배포 없이 다음 30분 실행부터 반영 |

`ops/reminderDispatch` 값:

| 값 | 동작 |
|---|---|
| `{mode:"off"}` 또는 문서 없음/잘못된 값 | 아무것도 보내지 않음 |
| `{mode:"allowlist", allowUids:["<운영자 uid>"], testDeploymentId:"<QA 번들 deploymentId>"}` | 운영자 계정만, `send-test-message`로(푸시를 누르면 비공개 QA 번들이 열림). uid는 저장소·로그에 쓰지 않는다 |
| `{mode:"operator-test", …}` | **운영자 한 계정, 지정한 30분 칸 하나, 한 번만.** 오늘 일기를 쓴 계정에도 보내는 유일한 경로(아래) |
| `{mode:"all"}` | 모든 신청자 |

`operator-test` 필드(하나라도 없거나 형식이 다르면 off):

| 필드 | 뜻 |
|---|---|
| `testId` | 이번 시험의 이름. 다른 시험이나 나중 설정을 잘못 닫지 않게 한다 |
| `uid` | 대상 계정. 이 계정의 알림 문서만 읽고 신청자 목록은 조회하지 않는다 |
| `testDeploymentId` | 푸시를 누르면 열릴 비공개 QA 번들 |
| `kstDate`, `minuteOfDay` | 시험할 날짜와 30분 칸. 계정이 앱에서 고른 시각과 같아야 한다 |
| `expiresAt` | 만료 시각(Timestamp). 이 시각이나 칸이 끝나면 off로 바뀐다 |
| `ignoreWrittenToday: true` | 오늘 작성 확인만 건너뛴다. 동의·계정 상태·시각·발송용 식별키·하루 1회 확인은 그대로다. 다른 모드에 적어도 무시된다 |

- 요청을 보내기 **전에** 같은 트랜잭션에서 off로 바꾼다. 중복 실행, 응답 유실, 중간 종료가 있어도 두 번 보내지 않는다.
- 순서: 대상 계정 확인 → `ops` 설정과 재확인 → `REMINDER_SENDING_ENABLED=true`로 스케줄러만 배포 → 칸이 지난 뒤 로그 확인 → `false`로 다시 배포 → `ops`가 off인지 확인.

긴급 중지: Firebase 콘솔 → Firestore → `ops/reminderDispatch` → `mode`를 `off`로. 최대 30분 안에 멈춘다. 이미 나간 요청은 취소할 수 없다.

## 알림 발송 규칙 (코드가 강제)

- 30분 단위 슬롯, 서울 시간. 추천 18:30·20:30, 직접 선택 30분 단위.
- 하루 1회: 서비스 날짜와 달력 날짜 둘 다 기준으로 발송 전에 **먼저 기록**(트랜잭션). 실패·시간 초과는 재시도하지 않는다(중복보다 누락이 안전).
- 그날(사용자 하루 경계 기준) 이미 쓴 사람은 건너뜀. 발송 직전에 한 번 더 확인.
- 알림 OFF·탈퇴·전체 삭제·계정 세대 변경 시 대상 제외. OFF는 발송용 식별키를 즉시 삭제.
- 결과 분류: `accepted`(API 수락) / `pushSent`(토스가 푸시 채널로 넘김) / `notDelivered`(수락됐지만 푸시 0건, 예: 토스 설정에서 알림 끔) / `rejected`(업무 오류) / `failed`(결과 모름). **어느 것도 기기 수신 증거가 아니다.**
- 실행당 최대 5,000명, 420초 예산. 넘으면 `truncated`로 기록하고 함수가 실패로 끝나 알림이 남는다. 늦은 발송(다음 슬롯 몰아 보내기)은 없다.

## 비용 추정 (알림)

가정: 대상자 1명 처리에 Firestore 읽기 약 9회(조회 1, 트랜잭션 3, 기록 확인 쿼리 2, 직전 재확인 3)와 쓰기 2회. 슬롯마다 빈 조회 최소 1회(하루 48회). 단가는 콘솔 공시 단가를 확인해야 하며, 아래는 Firestore 일일 무료 할당량(읽기 5만, 쓰기 2만)과 비교한 수치다.

| 알림 신청자(매일 발송 대상) | 읽기/일 | 쓰기/일 | 무료 할당량 대비 | 처리 시간(8병렬, 건당 0.3~0.5초 가정) |
|---|---|---|---|---|
| 100 | 약 950 | 200 | 2% 미만 | 슬롯당 수 초 |
| 1,000 | 약 9,000 | 2,000 | 약 18% | 슬롯당 수십 초 |
| 10,000 | 약 90,000 | 20,000 | 읽기 초과(약 4만 건 유료) | 추천 슬롯에 몰리면 슬롯당 5,000명 상한에 닿을 수 있음 → `maxConcurrent` 16 또는 Cloud Tasks 분산 필요 |

- 다른 기능의 읽기·쓰기도 같은 할당량을 쓴다. 이 표는 알림 몫만 계산했다.
- Functions 호출은 하루 48회로 무료 범위 안이다.
- 토스 메시지 발송 비용과 한도는 콘솔 정책을 확인해야 한다. 알려진 한도는 사용자당 분당 10건, 앱당 분당 15,000건이며 이 설계는 둘 다 넘지 않는다.
- 예산 알림은 알려 주기만 하고 **과금을 막지 않는다**. 실제 차단 수단은 위의 킬 스위치다.

## 분석 이벤트 사전(내부 운영 문서 — 처리방침에는 싣지 않음)

| 이벤트 | 주요 파라미터 |
|---|---|
| `dj_boot_started`, `dj_app_ready`, `dj_app_connection_failed` | `load_duration`, `failure` |
| `dj_onboarding_*` | `onboarding_stage`, `flow_variant`, `motion`, `completion_method` |
| `dj_writer_opened`, `dj_writer_save_attempted`, `dj_diary_saved`, `dj_diary_written` | `mode`, `first_record`, `entry_day`, `write_count_band`, `entry_context` |
| `dj_screen_viewed`, `dj_artwork_viewed`, `dj_collection_month_opened` | `screen`, `artwork_surface`, `month_relation` |
| `dj_search_used`, `dj_rediscover_started/completed` | `search_kind`, `search_scope`, `render_status` |
| `dj_reminder_enabled`, `dj_reminder_time_changed` | `reminder_choice` (`recommended_1830` / `recommended_2030` / `custom`) |
| `dj_reminder_disabled`, `dj_reminder_failed` | `failure` |
| 공통 | `utm_source/medium/campaign/content` (발급 링크 4개 기준), SDK가 붙이는 `anonymous_key` |

전체 목록과 허용값은 `src/analytics/events.ts`가 기준이다. 일기 제목·본문, 검색어, UID, 토스 식별키는 보내지 않는다.

### 계정별 이용 통계 중단 (처리정지 요청 처리)

1. 이용자가 문의하기로 요청하면 문의가 저장된 경로 `users/{uid}/supportTickets`에서 계정을 확인한다.
2. Firebase 콘솔 → Firestore → `userLifecycle/{uid}`. **문서가 이미 있는지 먼저 확인한다**(없는 문서를 새로 만들면 가입 시각이 없어 새 일기를 못 쓴다).
3. 필드 `analyticsStopped`(boolean) = `true`를 추가한다. 다른 필드는 건드리지 않는다.
4. 다음 앱 실행부터 그 계정은 `dj_` 이벤트를 하나도 보내지 않는다. 다른 기기에서도 같다. 문의에 답변한다.
5. 다시 켜 달라는 요청이 오면 필드를 지우거나 `false`로 바꾼다.

- 다정록이 보내는 이벤트만 멈춘다. 토스 앱이 스스로 수집하는 정보와 이미 전송된 이벤트는 토스에 요청해야 한다.
- 새 번들과 `diaryApi` 배포가 있어야 동작한다(PR #87). 이미 출시된 번들은 분석을 켜지 않았으므로 대상이 아니다.
- **지표 해석:** 계정 확인 전의 이벤트는 확인이 끝난 뒤 보낸다. 끝내 연결하지 못한 실행은 `dj_boot_started`·`dj_app_connection_failed`에 잡히지 않으므로 연결 실패율이 실제보다 낮게 보인다. 실제 장애는 서버 로그로 본다.

## 되돌리기

- 알림만 멈추기: Firestore `ops/reminderDispatch`의 `mode`를 `off`로 바꾼다. 다음 30분 실행부터 멈추고 다시 배포할 필요가 없다.
- 앱: 콘솔에서 이전 출시판 20261212-16으로 롤백한다. 그때는 `diaryApi`도 이전 리비전(diaryapi-00005-hig)으로 트래픽을 되돌려 고지 버전을 맞춘다.
- 이용 통계만 멈추기: 계정별 중단은 위 절차. 전체 중단은 `analyticsAllowed`를 `false`로 응답하도록 `diaryApi`를 배포한다.

## 진행 기록

- 2026-12-13: 20261213-20 출시(07:53). 순서대로 `diaryReminderDispatch`(00005, 발송 ON)와 `diaryApi`(00006) 배포. 08:00 운영자 계정만 허용한 상태로 첫 실제 발송 → 수신·열기·저장 확인 → 08:59 전체 발송 ON. 출시 뒤 1시간 서버 오류 0건(무토큰 점검 요청 401 1건 제외). tossAuth·dailyCleanup·reminderApi·규칙 미변경.
- 2026-12-12 (5): 16:30 운영자 1회 테스트 발송(서버 기준 1건). 스케줄러 배포 00002(OFF) → 00003(ON) → 00004(OFF). 직접 정하기 시간 카드의 흰 배경 수정(PR #88, 실기기에서 발견).
- 2026-12-12 (4): 운영자 1회 테스트 모드(PR #86), 계정별 이용 통계 중단(PR #87). 처리방침 7번 문장을 실제 통제 범위에 맞춤.

- 2026-12-12 (3): PR #83·#84 병합. #84는 reminder-qa 빌드 가드가 미리보기 문구("검수용")를 잡아 수정. 알림 백엔드 배포(발송 OFF), QA 번들 업로드.
- 2026-12-12 (2): 운영자 결정으로 통계 거부 스위치 제거, 처리방침 개정안을 기존 구조 안의 간결한 문장으로 교체. 이벤트 세부는 이 문서에서만 관리.
- 2026-12-12: 알림 백엔드 개편(런타임 스위치, 분할 조회, 결과 분류), 프런트 알림 게이트·통계 거부 스위치·알림 이벤트, 출시 감사의 법률 검토 구분(운영자 자체 검토 ≠ 외부 자문), 법률 개정 초안 작성. 운영 환경 변경 없음.
