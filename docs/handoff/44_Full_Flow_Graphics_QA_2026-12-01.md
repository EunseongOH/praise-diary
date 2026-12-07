# 다정록 — 전체 사용자 플로우·작품 출처·모션·전 화면 그래픽 QA 명세

> 2026-12-01 · **Claude Code의 실제 실행/보고 요구사항**. 기존 Playwright 54건과 2026-11-27 샌드박스 6장면 모션 테스트 성공만으로 서비스 품질 '완료' 선언 금지.
>
> 이 문서는 `43_Product_Decisions_2026-12-01.md`와 함께 사용. 데이터 구조/디자인/이미지 소유권을 임의 변경하지 않는다. 실서비스의 개인 원문이 아닌 **가짜 fixture만 사용해 공개 CI 증거** 작성.

## A. 코드에서 모든 그래픽 호출 지점 인벤토리하기

먼저 `rg -n 'ArtworkSlot|SnowflakeArtwork|SnowflakeStatic|SnowflakeEvent|GraphicArtwork|MonthlyArtworkPreview|GestureArtwork|MonthTile|<canvas|snapshot|reducedMotion' src` 실행. 아래 표 외 누락 호출 지점이 있으면 추가. 각 표면에서 `userId(서버 검증 맥락만) / month / artworkKey / rendererVersion / entries와 revisions / distinctDays / seed / variant / motion / read source / cache key`를 조사해 `docs/qa/graphics-surface-inventory.md` 작성.

| 표면 | 주요 파일 | 기대 동작 / 검수 기준 |
|---|---|---|
| **홈 작품** | `HomeShell.tsx`, `ArtworkSlot.tsx`, `SnowflakeStatic.tsx` | 현재 월의 **실제 사용자 원문**. 유효 날짜/글자 그대로, 0일 빈 상태, 1~15일 구조/idle 모션, 다른 월 선택 시 정확한 글자 |
| **홈 달력 ↔ 작품** | `HomeShell.tsx`, `App.tsx` | 기록일 표시·선택/월 이동·돌아오기 상태 복원, 잘못된 중복 조회·다른 월 아트 없음 |
| **작성 → 저장 완료** | `WriterLayout.tsx`, `App.tsx`, `SnowflakeEvent.tsx`, `SnowflakeArtwork.tsx` | **서버/저장 성공 이후만** 재생; 첫 0→1 아래→위, 새 날짜→새 영역, 같은 날→열린 영역에 글자, 완료→한 번 보상, settle→idle |
| **첫 방문·신규 월 소개** | `EntryExperience.tsx`, `MonthlyArtworkPreview.tsx` | 승인된 **실제 완성 아트 렌더러+오직 가상 프리뷰 fixture**. 현재 사용자 본문을 안내에 혼합하지 않음. 1월 미제작은 가짜 양 금지 |
| **도감 2열 카드** | `CollectionScreen.tsx`, `src/components/content.tsx` | 일수·시드·글자 대응은 동일, **작은 정지 경량 표현**. 작성 중/완성/미완성/빈 달/미래 잠금/미제작 구분. 전체 과거 Canvas 일괄 실행 금지 |
| **도감 월 상세** | `CollectionScreen.tsx`의 `MonthlyGraphicDetail` | 해당 월 원천을 필요한 때만 가져와 실제 작품, 홈/카드 정착 상태와 논리적으로 동일. 그달 원문 목록 연결 |
| **핀치/팬 큰 그래픽** | `GestureArtwork.tsx` + ArtworkSlot | 기본 1배, **1~3.2배 핀치·팬**, 글자/문장 인접 읽기, 스크롤과 충돌 없음. 확대 +/- 버튼·배율 힌트 없음 |
| **재방문/저장 화면 복귀** | `App.tsx`, Snowflake clocks | 앱 종료·다른 탭·뒤로 후 RAF·리스너 누수 없고, 이미 성공 처리된 이벤트 무한 재생/이중재생 없음 |
| **2단계 스냅샷** | 신규 SnapshotRepository / `41_...` | 목표 최초 milestone, 기록 가능 월 마감 후 변경 시 final, revision/삭제 반영, 소유자별 비공개 캐시, 저용량 도감 썸네일 |
| **샌드박스 QA** | `SandboxSnowflakeQA.tsx`, `scripts/smoke-ait-snowflake.mjs` | 가상 1·5·15일, idle/첫 기록/growth/addition/complete/reduced-motion. 실제 사용자 데이터로 오인되지 않는 QA 전용 |

### 전체 앱 여정 (단순 연구화면이 아닌 실제 앱)
1. 앱 진입 → 첫 방문·다음 방문·새 월 분기(실 아트가 있는 월만 상세 프리뷰) → 홈.
2. 홈 오늘(기본)/어제 선택 → 회고 질문 2개(선택 안 해도 가능) → 실제 본문 입력 → 저장/초안·실패 복구 → 저장 모션 → 홈.
3. 홈 작품 ↔ 달력 → 일기 선택 → 상세 → 마음 덧붙이기/편집/삭제 → 월간 작품 변화.
4. 홈 내 기록 보기 → 검색·월 필터·페이징 → 목록 → 상세 → 수정/삭제 → 3가지 이전 진입경로 맥락 복원.
5. 꺼내보기 10편 잠금 → 달성 이후 가상의 아닌 **내 일기 1편** 재발견 → 동일 날짜의 다른 편도 후보 → 일기 상세 이동.
6. 도감 현재·과거 미완성·완성·빈 달·미공개 미래 월 → 월 상세 → 확대/원문 목록 → 수정·삭제 후 모든 표면 갱신.
7. 설정의 날짜 경계·움직임 줄이기·기록 일괄 삭제/전체 서비스 데이터 삭제, 앱 종료/새 기기/타 계정 전환 및 인증 실패.

## B. 반드시 입증해야 할 계산 불변식 (단위 테스트 + E2E)

**1. 본문 글자 출처 무결성**: 렌더러에서 사용한 가시 glyph마다 원본 `DiaryEntry.id + entryDate + body grapheme 범위`의 증거와 copyIndex/anchor가 존재. 예술적 echo는 실제 글자에서 추출되어 출처가 명시돼야 함. 출처 없는 새 문장/폰트로 대체된 허위 텍스트/다른 유저 본문/선택 질문 `referencePrompt`/회고/제목/UX 문구/프리뷰 fixture 혼입은 P0. 한글 조합·영문·숫자·Emoji(ZWJ)·문장부호·공백·줄바꿈·짧은 1~2자·긴 문장 처리 정의.
**2. 서로 다른 날짜 수** = `Set(entries.filter(active).map(entryDate)).size`. 같은 날짜 두 번째 일기를 쓰면 글자가 늘되 **인정일수/높이는 그대로**. 이미 열린 구조 안에서 새 글자가 자연스럽게 합류.
**3. 결정성과 안정성**: user/month/entry IDs/dates/body/rendererVersion/seed가 같으면 화면 크기 및 정지/모션 스타일 차이와 무관하게 같은 글자/핵심 anchor를 재현. 일기 배열의 조회 순서가 바뀌어도 createdAt/id를 기준으로 안정적 정렬. 본문 한 글자 바꾸면 관련 월 revision/cache 바뀌고 옛 glyph가 사라짐. 다른 월/사용자 캐시는 변하지 않음.
**4. 월간 성장 단계**: 0일에는 고스트 outline/선노출 없음, 1일은 최소 하단 작은 결정, 2~14일에는 새 날짜의 실제 글자/구조가 한 단계씩 추가, 15일 연구 최종 I3와 provenance/정적 동일성. **가시 영역은 아래→위 단조 증가**. 기존 글자의 anchor가 새 입력 때문에 무작위 점프하면 실패.
**5. 모션/완료**: 새 저장 성공 전 리플레이 금지. 0→1 성장/4→5 성장/같은 날 addition/정식 target 첫 completion만 각각 단발, 렌더가 느려도 영구 pending 없음. 유휴 애니메이션은 파티클 보상과 다르게 조용하고 지속적. 화면 이탈에서 Canvas worker/RAF 정리. 앱·OS 모션 감소 모드에서는 정지 글자 아트가 여전히 정확함.
**6. 저장·삭제·연동**: 같은 날짜의 일부 글 삭제 시 인정일 유지 및 해당 글자 제거, 마지막 글 삭제 시 일수 -1·높이 감소, 완료 미달로 복귀 시 완료 이미지 비노출, 과거 월 데이터 수정/삭제로 스냅샷 재생성/무효화.

## C. 날짜별 0~15일 전체 정합성 체크

| 상태 | 사용자에게 보여야 할 것 | 기계검사 |
|---|---|---|
| **0** | 0일 아트 실제 글자 없음·일기 쓰기 CTA; 가짜 완성 outline 없음 | visible glyph count 0, phantom particles 0 |
| **1** | 실제 첫 본문의 글자 씨앗, 아래→위 첫 성장 | source provenance + frame t0/중간/정착 |
| **2,3,4** | 매일 새 구조/글자, 이전 원문 유지 | day-level ledger diff, anchor 변동 이유 |
| **5,6,7** | 아래부터 더 풍성해지는 부분 결정/가지 | screen capture + day growth height |
| **8,9,10** | 코어 연결·본체/입자 단계 자연스러움 | upper unrevealed region leak=0 |
| **11,12,13,14** | 상단 팔로 점차 연결, 14일에 15일 완성 선노출 없음 | silhouette difference + provenance |
| **15** | 기존 I3 완성형 연구 타이포 작품, 실제 glyph가 모두 추적 가능 | final parity at frozen time + source ledger |
| **16~19** | 실제 목표 이후에도 글자 계속 추가, 높이 100% 상한 | no duplicate completion, revision increment |

연구용 15단계와 실제 2026-12 `targetDays:null`을 구분. 해당 월 목표일 수를 확정하기 전 실사용자 milestone이나 완성 배지를 만들지 않는다. **일기 두 편이 같은 날짜인 1일/2편 상황**도 반드시 별도 비교.

## D. 테스트 fixture의 설계 (실제 사용자 데이터 업로드 절대 금지)

- 사용자 A: 2026-12-01~15에 *서로 다른 일자*, 각 일기 원문에 겹치지 않는 고유 가상 단어(예: 「연두구름01」 / 「분홍종이02」) 포함; 원문→glyph ledger에 특정 토큰의 글자가 출현하는지 검사.
- 같은 12월 5일 추가 일기, 100~1000자 길이, 1글자만 있는 기록, 2개 서로 다른 ID의 같은 본문, 저장 후 수정, 같은 날짜 일부/전부 삭제.
- 사용자 B: 사용자 A와 유사 월/날짜를 갖지만 명확히 다른 본문, 캐시·원문·스냅샷 혼입을 테스트.
- 선택한 회고 질문과 마음 덧붙이기에만 나타나는 고유 토큰을 심어 **글자 눈꽃에서 절대 등장하지 않음**을 증명.
- 날짜 경계 2026-12-31 23:59/2027-01-01 00:00/02:59/03:00, KST 00:00·03:00 두 설정. 작성 중 경계 이동 후 원문과 entryDate 고정.
- Frame test: 동일 기기/viewport/font/DPR와 재현 가능한 art clock·seed를 사용, source ledger와 pix/frame **둘 다 확인**. CI 리포트에는 개인 원문 아닌 가상 테스트 데이터만.

## E. 화면별 모션의 의도적 차이

| 화면 | 허용/필수 | 금지 |
|---|---|---|
| 홈 아트 | 천천히 살아 있는 I3 idle, 국소 strand 앞뒤 20초 교대, 미세한 겨울 빛 | 무작위 jitter, 공격적인 global spin, 큰 glow/깜빡임 |
| 저장 완료 | 실제 새 본문 glyph 합류·첫 growth·same-day enrichment; 완성은 실제 목표 달성 첫 1회 | 저장 미완료 상태인데 축하, 뒤로 갔다가 매번 재생 |
| 도감 카드 | 경량 **정적** thumbnail/캐시, 보이는 타일만 lazy | 과거 모든 Canvas/전체 본문을 한꺼번에 실행 |
| 월 상세 | 정확한 월/원문/시드/단계, 의도된 idle 또는 정적 (사양 기준) | 다른 월/가상 fixture 캐시, stale glyph |
| 핀치 확대 | 동일 원문 실제 읽기/연속성 1~3.2배, 선택적 pan | 고정 +/- 버튼, 글자 재배치/Canvas 깨짐, 홈 스크롤 간섭 |
| 첫 방문 프리뷰 | **실제 등록된 월 작품**의 가상 완성 소개(작품 준비 중이면 짧은 폴백) | 사용자 기록 사용, 1월 가짜 양 |
| 스냅샷 | 정착된 글자 기반 정지 결과, milestone/final의 사용처 구분 | 공개 URL, 삭제한 원문 재노출 |

## F. 움직임의 자연스러움 = 시각 QA (숫자만으로 PASS 안 됨)

자동 테스트: (1) Idle t0/t1/t2 실제 Canvas 픽셀 차이 (2) 연속 프레임에서 좌표·각도의 과도한 점프/불규칙 jitter 탐지 (3) 성장 이벤트 단계 중간 상태와 settled state 모두 확인 (4) 파티클 이벤트 종료 후 RAF/overlay cleanup (5) 첫 0→1이 빈 이전 snapshot을 기다리지 않는지 (6) 실제 저장 이벤트 재진입시 일회성, ‘다시 보기’ 의도 재실행 성공 (7) reduced motion으로 미세 Idle까지 적절히 정지 (8) 웹앱, 실제 빌드 dist, 토스 QR **환경별 독립 테스트**.

사람의 UX 판단: 사용자 시각으로 **1/2/3/5/8/10/14/15일**을 같은 각도·속도·폰트로 동영상 비교; '매일 다른 느낌으로 자라는가?', '실제 한글이 연결돼 읽히는가?', '같은 날 추가가 느껴지는가?', '과장·눈아픔·멀미 없이 부드러운가?', '한 달 작품을 보고 싶어지는가?' 각각 PASS/IMPROVE/DESIGN-DECISION. 연구 숫자(데스크톱 FPS 45 등)를 모바일 보장치로 오인하지 말 것.

실기기: Android/iOS Toss WebView, 320/390/430px, CPU 느린 단말, 200% 글자, 키보드, 앱 전환/복귀, 화면 회전, 폰트 네트워크 끊김, 완전 오프라인, 각자 reduced-motion ON/OFF, 확대·터치 스크롤, 새 월 전환 시 성능/메모리 누수. 리포트에 FPS p50/p95, long task, worker latency, 메모리 사용, 동시 Canvas 수 기록; 기준은 측정 후 사용자와 협의.

## G. 이 일의 완료조건과 증거

- 모든 화면 상태를 **PASS/FAIL/BLOCKED/NOT_RUN**으로 표기한 `docs/qa/graphics-surface-matrix.md`를 작성. 실제 QA 하지 않은 iOS/Android를 PASS로 기록 금지.
- 각 표면의 동일 user/month/entry revision별 글자 provenance/일수/스냅샷 revision 비교표와 가상 데이터 기반 스크린샷 또는 짧은 비디오 저장. 공개 repo에 실제 원문·인증정보·실 사용자 UID 저장 금지.
- 홈/달력/일기 작성/저장 후/도감/상세/확대/꺼내보기/설정 사이 E2E를 새로 만들고, 샌드박스의 가짜 완성 15일 테스트만으로 검수 끝내지 말 것.
- 문제 발견 시 **재현 실패 테스트 → 수정 → unit/Playwright/앱인토스 .ait 샌드박스 빌드 → 다시 E2E → 화면 검수** 순서. P0 결함이 남으면 '완료' 선언하지 말 것.
- 실행 명령: `npm ci`, `npm run check`, `npm run test:e2e`, `npm run test:ait`, `npm run bundle:ait:review` 및 `node scripts/smoke-ait-snowflake.mjs`(빌드환경/설정 조건 충족 시). CI 결과 링크·커밋·사례 ID 남길 것. **운영 출시용 bundle:ait:release는 실제 인증·영구 저장/약관 준비 전 차단**.

## 원본 연구·구현 참조
- `src/graphics/artworkRegistry.ts`, `src/graphics/ArtworkSlot.tsx`, `src/graphics/snowflake/sourceAdapter.ts`, `src/graphics/snowflake/core/snowflakeGrowthReplay/identityLedger.ts`
- `docs/spec/29_Gate3A_Snowflake_Daily_Growth_Structure_Study_v1.0.md`, `30_Gate3C_Snowflake_Completion_Moment_Study_v1.0.md`, `41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md`
- `docs/handoff/33_Snowflake_Service_Integration_Plan_2026-11-26.md`, `src/screens/SandboxSnowflakeQA.tsx`.
