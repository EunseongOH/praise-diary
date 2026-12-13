# 다정록 Analytics · 퍼널 · UTM 도입 준비 (2026-12-12)

## 현재 화면에서 확인된 이벤트 (토스 콘솔 제공, 최근 14일)
- 앱인토스 자동: 활성 heartbeat 474, 체류 이벤트 37, 미니앱 진입 34, 백그라운드 스킴 호출 3.
- URL 기반 화면: `/::screen` 30, `/privacy::screen` 4, `/terms::screen` 2.
- 사용자 행동 커스텀 이벤트는 최신 main 코드에서 Analytics 호출이 없어 **아직 없음**. 콘솔의 파라미터 탭은 이미지에 표시되지 않아 실제 수집 파라미터는 미확인.
- 이벤트 발생 건수는 고유 사용자 수가 아니다. heartbeat를 MAU, DAU로 사용하거나 화면 조회/진입을 바로 전환율 분모·분자로 사용하지 않는다.

## P0 퍼널 (정의)
| 단계 | 이벤트 | 정의 | 주의 |
| --- | --- | --- | --- |
| 1 | `dj_app_ready` | Toss 인증과 계정 데이터 연결 완료 | 외부 클릭이나 전체 앱 진입과 다름 |
| 2 | `dj_writer_opened` | 일기 작성기 실제 열림 | 반복 작성도 포함; first-touch 퍼널은 고유 이용자 기준 |
| 3 | `dj_notice_viewed` | 첫 저장 약관 안내 노출 | 약관을 열었다 돌아와도 한 페이지 로딩당 최초 1회 |
| 4 | `dj_notice_confirmed` | 서버 응답에 따라 동의 확인 성공 | 약관 열람과 동의는 다름 |
| 5 | `dj_diary_saved` | 서버에서 일기 커밋 성공 반환 | `first_record=yes`는 작성 당시 계정의 기록 총수 0개인 신규 저장에만 |
| 6 | `dj_screen_viewed`·`dj_rediscover_completed` | 홈·도감·작품·꺼내보기 이용 | 화면 중복 열람은 중복 이벤트로 집계 |

P1은 1일/7일 뒤 재방문, 일기 작성 일수, 월간 작품 완성 및 유리병 사용 등. 정밀 코호트와 고유 이용자 전환율은 토스의 사용자 단위 이벤트 분석 지원 여부를 콘솔에서 검증해야 한다.

## 네 채널 UTM 표준
- 채널: `tiktok`, `youtube`, `instagram`, `x`, `threads`(2026-12-13 추가) (예비값: blog/newsletter/kakao).
- `utm_medium`: 자연 콘텐츠는 `organic_social`, 광고는 `paid_social`.
- `utm_campaign`: `launch_2026_12` 같이 통일된 이름.
- `utm_content`: `short_01`, `reel_01`, `profile_01` 등 콘텐츠별 별칭. 같은 채널에서도 게시물마다 고유하게 부여.
- 개인 ID, 계정 ID, 칭찬일기 텍스트, 검색어, 자유 입력, 고유 방문자 ID를 파라미터에 넣지 않는다.
- `readCampaign`은 정확한 형식의 allowlisted UTM 3개가 모두 있을 때만 사용. 앱 URL 원문/기타 query는 통계로 보내지 않고 저장하지 않는다. 분석 이벤트는 앱이 열린 한 WebView 인스턴스에서만 attribution 정보를 참고하며 쿠키/로컬 DB에 저장하지 않는다.

생성 예시:
```bash
node scripts/print-campaign-links.mjs launch_2026_12 short_01
```

출력되는 `intoss://dajeongrok?utm_source=...`는 **딥링크 초안**이며 SNS용 HTTPS 링크가 아니다. 토스앱 내 `getTossShareLink(deepLink)`로 각 링크를 변환하고 결과를 기록해야 한다. SDK가 만든 실제 URL은 추측해 만들지 않는다. `intoss-private://` 테스트 링크를 광고에 배포하지 않는다.

## 검증 계획
1. 토스 앱의 공식 SDK와 `Analytics.log({log_name,log_type:'event',params:{...}})` envelope를 정확히 사용한다. 잘못된 평탄화 시 이벤트명만 나오고 파라미터가 사라질 수 있다.
2. Android/iOS에서 틱톡/유튜브/인스타그램/X 링크를 실제 SNS 인앱 브라우저로 열어 토스 이동 여부, UTM 전달 여부를 각각 확인한다.
3. 토스 콘솔 이벤트 탭+파라미터 탭에서 UTM 값이 확인되는지 **다음 날까지** 재확인한다. 비공개 QR 테스트는 수집되지 않을 수 있다.
4. 채널 외부 노출→클릭 CTR은 각 SNS 자체 통계, Toss 앱 진입→일기 저장 전환은 Toss 이벤트로 나눠 집계한다. 서로 다른 측정 환경의 숫자를 단순 나누지 않는다.
5. 운영 시 이용자 이벤트/캠페인 파라미터 처리 목적·보유 기간·처리 위탁 여부·동의 필요 여부를 먼저 법률 검토하고 공개 개인정보처리방침에 반영한다. 현재 `2026-12-10` 문서와 서버 동의 버전을 자동 변경하지 않는다.

**안전 장치:** 구현 코드에는 향후 사용할 이벤트 호출을 준비하되, `VITE_BEHAVIOR_ANALYTICS`는 기본 OFF, `scripts/build-ait-review.mjs`에서는 명시적으로 `''`로 강제한다. 사용자 계정의 동의/데이터/서버 구조는 변경하지 않는다. 실제 수집 활성화는 별도 검토, 실기기 데이터 QA 및 명시적 결정 후 진행한다.
