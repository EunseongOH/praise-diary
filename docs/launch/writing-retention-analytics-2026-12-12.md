# 다정록 — 실제 일기 작성 기반 활성·리텐션 및 제품 행동 이벤트 (2026-12-12)

기반: 최초 방문 퍼널 Draft PR #75. 본 문서는 그 위에 쌓는 확장 PR의 이벤트 계약이다. PR #76은 GitHub Actions 전체 검증을 위해 임시로 main을 기준으로 하며, PR #75를 먼저 병합한 뒤 변경 사항만 순서대로 검토한다.
**운영 수집 OFF**: `VITE_BACKEND=firebase` + 명시적인 `VITE_BEHAVIOR_ANALYTICS=1`에서만 SDK 호출을 준비하며,
AIT 패키지 빌더는 `VITE_BEHAVIOR_ANALYTICS:''`을 강제한다. 개인정보처리방침·SDK·Android/iOS 콘솔 실제 이벤트 및 params 검증 없이 활성화하지 않는다.

## 1. 핵심 성과 지표: 앱 사용과 일기 작성은 다르다

| 측정 질문 | 이벤트 / 집계 | 정의 |
|---|---|---|
| 몇 명이 서비스를 이용했나? | Toss 기본 앱 진입, `dj_app_ready` | 로그인/초기 연결에 성공한 사용자. 다정록을 *기록*한 것은 아님. |
| **몇 명이 오늘 실제로 칭찬일기를 썼나?** | **`dj_diary_written`** | `writer.commit()`이 *새 기록*을 서버에 저장했다고 응답한 경우만. 수정·초안·저장 버튼·실패 제외. SDK 이벤트가 여러 번 발생해도 **사용자별 하루 고유 수(UU)** 집계. |
| 첫 저장 후 다음 날에도 썼나? | `dj_diary_written` D1 cohort | 측정 시작 후 **최초로 관측된** 신규 저장일을 D0으로 하여 D1에도 신규 저장에 성공한 사용자 비율. 보관된 일기 날짜가 아니라 이벤트 발생시각. |
| D7에도 썼나? | `dj_diary_written` D7 cohort | D0에 실제 신규 저장한 사람 중 7일 뒤 날짜에 신규 저장한 고유 이용자. D1~D7 내 누적 재작성률은 다른 지표로 별도 표기. |
| 주 3일 이상 꾸준히 썼나? | `dj_diary_written`의 **서로 다른 이벤트 발생일 3개 이상** | 지난 7일 사용자별 distinct KST writing days. 단순 앱 방문 수, 기록 수 또는 글의 `entryDate`와 혼동하지 않기. 콘솔에서 다중날짜 사용자 집계가 불가하면 외부 사전 검토된 코호트/집계 체계 필요. |
| 월별 얼마나 작성했나? | `dj_diary_written` monthly unique writers 및 events | 사람 수와 기록 건수 모두 보고. 같은 날 두 기록을 남긴 사용자를 DAU에 두 명으로 넣지 않음. |
| 월간 목표 달성은? | `dj_monthly_goal_reached` | **확정 targetDays가 있고**, 서버 데이터가 충분해 새 기록의 날짜 증가가 목표 경계를 처음 넘을 때만. 2026년 12월 목표는 아직 `null`, 이벤트가 나오지 않는 것이 정상. |

Toss 콘솔은 커스텀 이벤트와 파라미터를 활성 지표에 사용할 수 있다고 발표했다(2026-06).
**추천 토스 핵심 활성 지표는 `dj_diary_written`**. 앱 재방문을 나타내는 기본 방문 리텐션과는 별개로 운영한다.
정확한 D1/D7 사용자 코호트·고유 사용자 수 조회가 실제 콘솔에서 지원되는지는 Android/iOS 실로그로 검증해야 한다.

### 중요: '첫 기록' 용어는 아직 제약이 있다

기존 이벤트 `dj_diary_saved`의 `first_record=yes`는 현재 *보관 중인 기록 수가 0개*라는 뜻이다.
신규 사용자 최초 작성이라고 볼 수 없다. 사용자가 모든 기록을 삭제한 후 다시 쓰면 다시 `yes`가 될 수 있다.
이번 `dj_diary_written.write_count_band`도 `first_current` 등 **현재 보유 기록 수 기준**이다. 평생 누적 횟수가 아니다.
따라서 코호트의 첫 저장은 **이벤트 수집이 활성화된 이후 최초 관측 `dj_diary_written`**으로 정의하고,
기존 고객을 제품의 최초 작성자로 오해해서는 안 된다.
전체 생애 최초 기록 여부·다른 기기/재설치 후 지속적 누적 작성일을 보장하려면 서버가 기록 커밋과 **원자적으로**
수명주기 메타데이터를 저장하는 별도 백엔드 계약 변경이 필요하며, 본 PR은 그 이력을 **만들었다고 주장하지 않는다**.

### 이벤트의 의미

- `dj_diary_written`은 성공한 신규 기록 저장 시 **매번 발생**한다. 사용자별 일일 중복 제거와 일간 코호트는 대시보드가 해야 한다.
- `entry_day=today|yesterday|older`는 작성된 일기가 귀속되는 **선택 날짜**에 관한 분류다. 실제 작성 날짜는 이벤트 발생 시각 기준(KST 및 해당 데이터 플랫폼의 타임존 설정 확인)이다.
- `write_count_band=first_current|2_to_4_current|5_to_9_current|10_plus_current`는 저장 직전 클라이언트가 마지막으로 확인한 **현재 보유** 기록의 개수다. 다른 기기에서 기록을 변경했다면 잠시 뒤처질 수 있으므로 정식 누적 작성 이력에 사용하지 않는다. UI 표시는 없고, 개인정보 원문도 보내지 않는다.
- `entry_context=home|calendar|archive|rediscover|record|saved|other`는 작성 화면에 진입한 맥락만 나타낸다. URL·정확한 기록·선택 텍스트는 포함하지 않는다.
- 기존 `dj_diary_saved(mode=new|edit)`는 총 저장 성공을 보되 신규 작성 활성 지표에는 `dj_diary_written`을 사용한다.
- 첫 관측 기록 이후 D1/D7/D30 분석은 **관측 시작일/코호트 완성 기간/마지막 집계일**을 고려해 미성숙 코호트를 제외한다.

## 2. 추가한 이벤트 10개

| 이벤트 | 언제 발생하는가 | 안전한 파라미터 |
|---|---|---|
| `dj_diary_written` | 실제 신규 기록 서버 저장 성공 때마다(수정 제외) | `entry_day`, `write_count_band`, `entry_context` |
| `dj_draft_restored` | 보관 중인 유효한 초안을 선택해 실제 작성기로 복원 | `mode` |
| `dj_writer_discarded` | 작성 중단 확인 대화상자에서 실제 '작성 그만하기' 확정 | `mode` |
| `dj_onboarding_stage_finished` | 온보딩 장면 종료 / 건너뛰기로 완료할 때 | `onboarding_stage`, `entry_scenario`, `duration_bucket` |
| `dj_onboarding_artwork_prepared` | 온보딩 성장 작품 렌더 준비/실패/타임아웃 | `render_status`, `duration_bucket`, `entry_scenario` |
| `dj_artwork_viewed` | 등록된 실제 작품 렌더러가 있는 홈/월별 상세 표시(빈 작품/예정 작품 제외) | `artwork_surface`, `month_relation` |
| `dj_collection_month_opened` | 도감에서 월별 타일 선택 | `month_relation` |
| `dj_monthly_goal_reached` | 확정 목표일수를 서버 저장으로 처음 넘긴 경우 | 없음 |
| `dj_search_used` | 검색어/덧붙인 마음 필터로 실제 검색 성공(400ms 디바운스 후, '더 보기' 및 캐시 재표시 제외) | `search_kind`, `search_scope` |
| `dj_rediscover_started` | 꺼내보기 사용 가능 상태에서 추첨 시작 버튼 누름 | 없음 |

**제외하는 데이터**: 일기 제목/본문, 회고 질문, 검색어, 검색 결과, Toss/Firebase UID, 서버 entry ID,
mutation ID, URL 전체, 입력 자유 텍스트, 에러 원문, 임의 레이블. 기존 UTM 허용값만 계속 보낸다.

## 3. 분석 및 주의 사항

### 권장 대시보드
1. **획득/활성**: 유입 → `dj_app_ready` → `dj_writer_opened(mode=new)` → `dj_diary_written`.
2. **초기 작성 UX**: `dj_writer_save_attempted` → 필요한 경우 약관 확인 → `dj_diary_written`; 취소는 `dj_writer_discarded`, 초안 복원은 `dj_draft_restored`.
3. **습관 형성**: 신규 작성자 D0 cohort 대비 D1/D7 재작성, 최근 7일에 2일/3일 이상 `dj_diary_written`을 발생시킨 사용자 비율.
4. **가치 체감**: 실제 작품 보기 `dj_artwork_viewed` 및 과거 기록 재탐색 `dj_rediscover_started/completed`.
5. **온보딩 품질**: 장면별 유입 대비 장면 끝난 시간 분포와 작품 준비 상태. Skip은 정상 완료, 백그라운드는 실제 이탈 증거 아님.
6. **목표 달성**: `dj_monthly_goal_reached` 이후 후속 작성. 목표 미확정/서버 월 데이터 미완료인 달은 분모에서 제외.

### 정확성 및 비용
- **타임스탬프**: 실제 서버 커밋의 응답에 연동해 이벤트를 보내므로 백데이트된 기록도 그 기록을 *저장한 날*의 활동이다.
- **계정**: 별도의 광고 분석 식별자나 식별 가능 ID는 추가하지 않았다. Toss SDK의 사용자별 통계 기능을 실기기로 검증할 것.
- **동일 사용자 1일 다중 작성**: 이벤트 개수와 일간 작성 활성자 수는 다르다.
- **완벽한 중복 제거 보장 아님**: 동일 WebView 세션에서는 성공한 서버 `mutationId`를 메모리에서 한 번만 계측하지만(분석 SDK로 ID 미전송), 네트워크 응답 소실/재시도 및 세션 간 WebView 이동으로 SDK 로그 유실·중복이 가능하다. 원천이 필요한 재무급 정합성은 서버 커밋 기반 집계 및 적법한 저장 정책이 별도 필요하다.
- **그림 렌더**: `dj_artwork_viewed`는 실제 등록된 렌더러가 화면에 표시되는 경로를 뜻하며, 각 그래픽이 GPU에 최종 완성된 첫 프레임까지 증명하지는 않는다.
- **체류시간**은 4개의 구간 값만 기록한다(<1s, 1~3s, 3~6s, 6s+). 파라미터에 미묘한 시각/원문을 포함하지 않는다.
- **테스트 범위**: `npm run test:analytics` + 전체 `npm run check`/브라우저 E2E + 토스 실기기 분리. 자동 테스트는 SDK 수집 성공을 증명하지 않는다.

## 4. 실기기·콘솔 체크리스트
- 신뢰 가능한 두 Toss 계정으로 실제 작성일을 달리하여 0일·다음날·7일 후 새 기록 저장 성공만 수집되는지 확인.
- 당일 2개의 기록은 두 건의 `dj_diary_written`이지만 **일간 고유 작성자는 1명**인지 확인.
- 날짜를 과거로 선택한 기록도 **저장 성공이 일어난 날**을 작성 활동일로 계산.
- 기존 일기 수정/초안 복원/저장 버튼 실패/약관 취소/전체 삭제/복원은 `dj_diary_written`이 아니어야 함.
- 초안 선택 후 성공적 복원만 `dj_draft_restored`; 초안 유실·보관 만료는 성공으로 세지 않음.
- 미완성 작성 취소, 도감 월 클릭, 등록 작품 감상, 검색 완료, 꺼내보기 시작/완료 각각 1회 테스트.
- 그래픽 준비 실패·대체 화면·축약 온보딩·모션 감소 등은 실제 경로/상태대로 나뉘는지 검증.
- UTM 4채널 진입→작성 시 해당 커스텀 파라미터가 실제 전달되는지 확인. 오프라인/재방문 UTM 유지는 아직 미구현.
- 개인정보처리방침 검토 및 운영 수집 활성화 별도 승인 전에는 **모든 실사용 행동 이벤트 수집 OFF**.
