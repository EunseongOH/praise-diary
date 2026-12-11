# 다정록 — 최초 방문부터 첫 기록 저장까지의 검증 가능한 전환 퍼널 (2026-12-12)

## 목적과 계측 경계

다정록은 **첫 진입/브랜드 화면 → 토스 인증·서버 연결 → 계정 기준 온보딩 → 사용 가능한 홈 → 첫 기록 저장**을 분리해서 본다.
2026-12-12 기준 코드 기반 이벤트 계약만 준비했다. 개인정보처리방침·콘솔 실제 파라미터·Toss WebView 실기기 QA 이전에는 **운영 분석 전송이 OFF**이다. 토스 자동 진입 이벤트와 커스텀 SDK 이벤트를 중복 집계하지 않는다.

### 1. 단계별 이벤트 계약

| 단계 | 이벤트 / 파라미터 | 의미/조건 |
|---|---|---|
| JS 부팅 | `dj_boot_started` | 엔트리 모듈 실행. index.html 정적 스플래시의 첫 페인트와 외부 SNS 클릭을 직접 측정하는 것이 **아님**. |
| 연결 완료 | `dj_app_ready` / `has_entries`, `first_visit`, `load_duration` | 실제 Toss 인증·계정/데이터 초기 연결 성공. `first_visit=yes`는 서버 기준 아직 첫 온보딩을 완료하지 않은 계정으로, 기기 최초 실행이나 앱 설치를 의미하지 않음. `load_duration`: <2초, 2~5초, 5~10초, 10초 이상. |
| 연결 오류 | `dj_app_connection_failed` / `failure=unavailable` | 인증/서버 초기 연결 실패. 탈퇴 계정 재가입 요구는 예외로 정상 절차이며 오류로 카운트하지 않음. |
| 장면별 진입 | `dj_onboarding_stage_viewed` / `entry_scenario`, `onboarding_stage`, `flow_variant`, `motion` | 아래 표의 장면이 실제 React 오버레이에 표시된 후 최초 1회. 계정 기준 `first`와 다른 방문 유형 분리. |
| 온보딩 종료 | `dj_onboarding_finished` / `entry_scenario`, `flow_variant`, `completion_method`, `onboarding_stage` | 자동 종료/건너뛰기/Escape 종료 및 그때 보던 장면 구분. **건너뛰기는 이탈 아님.** |
| 홈 노출 | `dj_screen_viewed` / `screen=home` | 온보딩 오버레이를 닫은 뒤 실제 홈이 드러난 시점. 이전에는 React 홈이 뒤에 있어도 집계하지 않음. |
| 첫 홈 안내 | `dj_home_hint_viewed` → `dj_home_hint_dismissed` / `hint_action=write\|dismiss` | 처음 기록이 없는 이용자의 홈 안내 노출·닫기 또는 작성으로 이동을 구분. 작성기 진입의 필수 단계는 아님. |
| 작성 시작 | `dj_writer_opened` / `mode=new` | 새 일기 작성기 실제로 열림. 편집은 `mode=edit`로 분리. |
| 저장 시도 | `dj_writer_save_attempted` / `mode`, `first_record` | 사용자가 저장을 눌렀고 내용/날짜 검사를 통과한 경우. 첫 저장 약관 안내 후 자동 재시도는 중복 집계하지 않음. |
| 약관 안내 | `dj_notice_viewed` → `dj_notice_confirmed` / `dj_notice_confirm_failed` | 법률 화면 접근과 동의 확인은 구분. 제출 동의 확인 서버 실패도 계측. |
| 저장 성공 | `dj_diary_saved` / `mode=new`, `first_record=yes` | 서버 `writer.commit()`이 성공 반환한 경우에만. 첫 기록 구분은 현재 계정 기록 수 0인 신규 저장. |
| 저장 실패 | `dj_diary_save_failed` / `failure` | 서버 커밋 오류. `unavailable` / `conflict` / `expired` / `other`로만 버킷화하고 오류 원문 전송하지 않음. |
| 앱 백그라운드 | `dj_app_backgrounded` / `last_step`, 선택 `last_onboarding_stage` | visibility hidden/pagehide 발생 시 최선 노력. **앱 종료/이탈 확증이 아니며 WebView가 로그를 전송하지 못할 수도 있음**. |

### 2. 실제 온보딩 단계

`src/screens/EntryExperience.tsx`가 관리하는 **6단계**:

| onboarding_stage | 사용자 경험 | 정상 전체 연출 기본 시간 |
|---|---|---|
| `brand` | 브랜드/타이틀 | 1,700ms (정적 스플래시에 이미 노출된 시간 반영) |
| `intro` | 서비스 개념 소개 | 1,800ms |
| `reveal` | 월별 작품 제목 공개 | 500ms |
| `gather` | 작품 성장/글자 모임 | 2,500ms (그래픽 준비에 따라 차이) |
| `hold` | 작품 감상 | 1,500ms |
| `fade` | 홈 전환 | 500ms |

`entry_scenario`: `first`(계정 첫 방문), `return`(기록 존재 재방문), `empty-return`(기록 없는 재방문), `new-month`(월 최초 소개).
`flow_variant`: `full`/ `short`. 2027-01 등 전용 미지원 작품에서는 첫 방문이라도 `short`가 될 수 있다.
`motion`: OS 모션 감소 `reduced`/ `default`. 감소 설정을 한 경우 일부 단계가 **처음부터 발생하지 않는 것이 정상**. 전 단계 도달률의 분모에 넣지 말 것.
`completion_method`: `automatic`, `skip`, `escape`. 사용자가 건너뛰기를 선택해 정상 홈으로 도달하면 **성공적인 온보딩 완료**이다.

### 3. 대시보드 권장 퍼널

**A. 전체 최초 접근/초기화 성공률:** 토스 자동 미니앱 진입(해당 시) → `dj_boot_started` → `dj_app_ready`. 서로 다른 집계 정의/SDK 영역이므로 **동일 단위·식별자·기간의 비교 가능성** 확인 전에는 비율로 제시하지 않는다. JS가 전혀 실행되지 않은 정적 스플래시/크래시는 커스텀 SDK가 잡지 못한다.

**B. 진짜 계정 첫 온보딩:** `dj_onboarding_stage_viewed(entry_scenario=first, onboarding_stage=brand)` → 같은 `first`의 `intro/reveal/gather/hold/fade` → `dj_onboarding_finished(entry_scenario=first)` → `dj_screen_viewed(screen=home)`.
`flow_variant=full` 및 `motion=default` 세그먼트에만 전체 장면 6개로 된 경로를 적용한다. `short`, `reduced`는 개별 경로로 따로 그린다. 단계별 원시 이벤트 개수를 고유 사용자 수나 실시간 이탈 수와 동일시하지 않는다.

**C. 첫 기록 전환:** `dj_writer_opened(mode=new)` → `dj_writer_save_attempted(mode=new,first_record=yes)` → (약관 안내가 필요한 경우에만) `dj_notice_viewed` → `dj_notice_confirmed` → `dj_diary_saved(mode=new,first_record=yes)`. 약관이 이미 확인된 사람은 약관 분기 없이 바로 저장에 도달하므로 **필수 순차 단계로 약관을 끼워 넣지 않는다**.

사용자 기준 퍼널과 세션 기준 퍼널은 다르다. **토스 콘솔이 사용자 식별/순서/최초 방문 세그먼트를 지원하는지 실제 로그로 검증**하기 전에는 정확한 전환율 또는 이탈률을 약속하지 않는다. 각 단계의 마지막 수신 이벤트는 '추정 중단 단계'이며 백그라운드 로그만으로 실제 서비스 포기를 단정하지 않는다.

### 4. 개인정보·전송·출시 안전 게이트

- `src/analytics/events.ts`는 엄격한 이벤트명/속성 enum과 값 allowlist만 사용한다.
- UTM은 기존 `readCampaign(window.location.search)`의 허용값만 보낸다. 이 UTM이 Toss 내부 딥링크에서 실제로 URL까지 도달하는지는 미검증.
- 일기 본문/제목·프롬프트 답·검색어·UID·entry ID·초안 ID·자유형 에러 메시지·쿼리 전체를 분석 파라미터로 보내지 않는다.
- 서버 응답 확인 이전의 저장 시도를 저장 성공으로 표시하지 않는다. 자동 약관 처리 재시도는 추가 저장 시도로 기록하지 않는다.
- `scripts/build-ait-review.mjs`는 운영 동등 번들에서 여전히 `VITE_BEHAVIOR_ANALYTICS:''`을 강제로 적용한다.
- 개인정보처리방침의 목적·동의/법적 근거·처리 주체·보유 기간 검토와 Android/iOS Toss WebView 실제 콘솔 이벤트/파라미터 검증 완료 후 **별도 결정**으로 활성화할 것.

### 5. 검증 시나리오

1. 신규 Toss 계정, 아직 기록이 없는 계정, 기록이 있는 계정을 구분하여 각각 시나리오를 검증한다.
2. 풀 모션으로 6단계 자동 완료 → 홈 1회, 건너뛰기/Escape → 정상 완료, 모션 감소/짧은 경로의 선택적 단계 생략 검증.
3. 각 화면에서 앱을 백그라운드로 보내고 다시 진입해 비정상적인 중복 집계 또는 진짜 재방문 오분류가 없는지 검증.
4. 작성기 열고 닫기 → 저장 시도하지 않았음, 약관 팝업 닫기 → 저장 시도만 있음, 약관 승인 후 자동 재시도 → 저장 시도 1회 + 저장 성공 1회.
5. 실제 서버 저장 실패 → `dj_diary_save_failed`, 성공하지 않은 저장을 `dj_diary_saved`로 보내지 않음.
6. 틱톡/유튜브/인스타그램/X별 공식 HTTPS 공유링크 → Toss 실기기 진입 → 이벤트의 UTM 파라미터 존재 검증.
7. SDK 비활성(현재 기본값)에서 주 경로가 동일하게 작동하고 수집되지 않음을 확인. 활성화 테스트는 법적 검토 완료 전 실사용 데이터에서 금지.

자동 검사: `npm run test:analytics`, `npm run check`, `npm run test:e2e` 및 별도 실기기 QA. 정적 테스트/CI 통과만으로 실기기 수집 성공을 주장하지 않는다.
