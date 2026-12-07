# 다정록 전체 사용자 여정 통합·실화면 검수 (2026-12-08)

브랜치 `feat/journey-integration-qa-20261207` (base: PR #45 `docs/legal-retention-toss-support-20261207` @ 8c2c0b7).
운영 Firebase·실계정·Toss 배포·Vercel·`main`과 무관하다. 검수 데이터는 모두 가상이며 서버에 저장하지 않는다.

## 1. 통합 기준 확인

| 확인 | 결과 |
|---|---|
| PR #37·#39·#40·#41·#42·#43·#44가 PR #45의 선형 조상인가 | 예 (`git merge-base --is-ancestor`) |
| PR #38(3D 실험실, #36에서 분기)이 포함되었는가 | 예 (PR #41에서 합쳐짐) |
| PR #45에 빠진 커밋 | PR #36 브랜치의 후속 2개: `971a435` 다른 기기에서 삭제된 일기를 뽑으면 꺼내보기가 아무것도 하지 않던 문제 수정, `749658c` 조회 구조 문서 |
| 처리 | 두 커밋만 cherry-pick (`d630f51`, `fdcfde5`). 충돌은 package.json 스크립트 1곳, 양쪽 유지 |

## 2. 이번 브랜치의 변경

| 커밋 | 내용 |
|---|---|
| `31ba982` feat(review) | 전체 여정 검수 하네스 `VITE_JOURNEY_REVIEW` (아래 3절) |
| `088b117` fix(rediscover) | 3D 준비 문구가 빠른 기기에서 몇 프레임 깜박이던 문제: 0.45초 뒤에만 나타남 |
| `8e063f6` fix(entry) | 첫 방문 스플래시 초기 포커스가 숨겨진 '건너뛰기'에 실패해 `<body>`에 남던 문제: 브랜드 장면 동안은 대화상자 자체에 포커스(링 없음) |
| `374e04d` test(journey) | `npm run test:journey` 전체 여정 E2E (실제 클릭, 그래픽은 화면 픽셀로 확인) |
| `29963d4` test(glass) | glass-integration 4건 실패 원인(고정 가짜 시계가 rAF 시각까지 멈춤) 수정 |

기존 기능·디자인 변경 없음: 제품 코드 변경은 위 두 fix(문구 지연, 포커스 대상)뿐이고, 검수 하네스는 릴리스 빌드에서 `JOURNEY = null`로 제거된다(`dist/`에 가상 문장·라벨·메뉴 페이지·쿼리 읽기 없음을 grep으로 확인).

## 3. 검수 환경 실행

```powershell
cd C:\Users\User\diary\praise-diary-journey
npm run dev:journey          # 기본 포트 5191, 다른 포트: node scripts/dev-journey.mjs 5192
```

- `http://127.0.0.1:5191/` → 신규 사용자 첫 스플래시부터 (새 탭마다 첫 방문)
- `http://127.0.0.1:5191/journey.html` → 시나리오 목록, 각 항목의 ‘처음부터’는 그 시나리오만 초기화

| `?journey=` | 시작 상태 | 확인 내용 |
|---|---|---|
| `new` (기본) | 기록 0, 방문 기록 없음 | 브랜드 → 소개 → 이달의 작품 → 빈 홈 첫 안내 → 첫 기록 |
| `return` | 기록 6 | 0.8초 브랜드 → 홈 |
| `empty-return` | 기록 0, 방문함 | 0.8초 브랜드 → 빈 홈 |
| `one` | 기록 1 | 첫 눈꽃, 같은 날·다른 날 저장 후 성장 |
| `ten` | 기록 10 | 꺼내보기 해제, 3D 유리병, 원문, 마음 덧붙이기 |
| `sixty` | 기록 64 | 쪽지 15개 상한, 긴 목록·검색 |
| `no-gpu` | 기록 10 | WebGL2 없는 기기와 같은 SVG 유리병 경로 |
| `reduce` | 기록 10, 앱 설정 움직임 줄이기 | 스플래시 수동 진행, 정지 눈꽃, 즉시 원문 |
| `new-month` | 기록 6, 이달 작품 미확인 | 이달의 작품 소개 후 홈 |

- 격리: 시나리오별 sessionStorage 키(기록·방문 표식), 탭별 초안 scope. 기존 `praise-diary:prototype:v1` 기록과 섞이지 않음. 같은 탭 새로고침은 실제처럼 재방문이 된다.
- 첫 방문 판정은 앱의 `readDeviceVisitScenario()`를 그대로 탄다. 시나리오는 기기에 있었을 방문 표식만 미리 둔다.
- 빌드 플래그: 스플래시·12월 눈꽃·3D 유리병 ON, 연구용 15단계 완성 재생 OFF (`VITE_SNOWFLAKE_COMPLETION_REPLAY=0`). 12월 목표 일수는 표시하지 않는다.
- 정적 빌드: `npm run build:journey` → `dist-journey/` (index.html + journey.html).
- 화면 상단 중앙의 작은 ‘검수 · …’ 표시는 클릭되지 않는다(아래 버튼을 가리지 않음).

## 4. ‘저장 후 눈꽃이 나타나지 않거나 그려지지 않는 문제’ 재현·원인

재현: `dev:full-flow`와 `dev:journey`에서 첫 저장 → 같은 날 추가 → 다른 날 3회를 실제 클릭으로 진행, 각 단계의 화면 밝은 픽셀을 측정(390px, DPR 2).

| 저장 | 상태 | 문구 | 눈꽃 가로 폭(px, DPR2) |
|---|---|---|---|
| 1 첫 기록 | first-growth | 작은 눈꽃이 피어나기 시작했어요. | 59 (0.4초 시점은 점 하나, 10) |
| 2 같은 날 | event | 눈꽃에 칭찬이 하나 더 쌓였어요. | 59 |
| 3 새 날짜 | event | 눈꽃에 새로운 글자가 더해졌어요. | 101 |
| 4 새 날짜 | event | 눈꽃이 조금씩 모습을 갖춰가요. | 110 |
| 5 새 날짜 | event | 남긴 칭찬이 눈꽃의 새 결이 되었어요. | 119 |

오류·예외 0건, 움직임 줄이기(OS)에서도 5단계 모두 정지 화면으로 그려짐. 즉 현재 통합 코드에서 **그리기 자체는 실패하지 않는다**. 사용자가 ‘안 나타난다’고 느낄 수 있는 실제 원인:

1. **플래그 꺼진 빌드** (`npm run dev`, 기본 `vite build`, `test:e2e` app 프로젝트): `VITE_SNOWFLAKE_ARTWORK`가 없으면 `ArtworkSlot`이 의도대로 ‘작품을 준비하고 있어요.’만 보인다. 검수는 반드시 `dev:journey`/`dev:full-flow`/`.ait` 검수 번들로 해야 한다.
2. **1일차 크기**: 중심→바깥 성장(사용자 확정)과 연구 15단계 배율 때문에 1일차 눈꽃은 300px 무대에서 약 30px(화면 폭의 8%), 첫 0.4초는 점 하나다. 결함이 아니라 미적 결정 사항(7절 A).
3. **실기기 위험(미검증)**: 눈꽃 상태는 module worker에서 만든다. worker가 비동기로 로드에 실패하면 `onerror` 처리가 없어 요청마다 6초 뒤 메인 스레드로 대체된다(`snapshots.ts` WORKER_TIMEOUT_MS). Toss WebView에서 worker 로드가 막히면 저장 직후 최대 6초간 빈 무대가 보일 수 있다. 연구 코어(`core/snowflakeGrowthReplay/snapshotStore.ts`) 변경이라 이번엔 수정하지 않았다.
4. 1월 이후처럼 작품 렌더러가 없는 달은 의도대로 플레이스홀더(1월 그래픽 미제작).

## 5. 3D 유리병 — SVG 대체 조건 (코드 기준 `src/components/JarArtwork.tsx`)

| 조건 | 결과 |
|---|---|
| 빌드에 `VITE_GLASS_3D` 없음 (현재 릴리스 기본) | 기존 V10 SVG 그대로 |
| WebGL2 컨텍스트 생성 실패/예외 (진입 시 1회 확인 후 즉시 해제) | K4/R2* SVG, three.js 청크도 받지 않음 |
| 앱 설정 움직임 줄이기 또는 OS `prefers-reduced-motion` (도중 변경 포함) | SVG, 추첨은 즉시 원문 |
| 3D 청크 로드 실패 (`JarLoadBoundary`) | SVG |
| 장면 생성 예외 (드라이버, 셰이더 컴파일, 캔버스 한도) | SVG |
| 준비가 5.5초를 넘김 | SVG |
| `webglcontextlost` | SVG. 이 화면에 머무는 동안은 SVG 유지(복구돼도 다시 3D로 바꾸지 않음), 다른 탭 다녀오면 새 장면 |
| 추첨 중 프레임/갱신 예외 | 같은 선택 쪽지로 SVG 재생 |
| 추첨 시작 후 3D 준비 완료 | 진행 중인 SVG를 바꾸지 않음(렌더러는 추첨 시작 때 1회 선택) |

3D 검사 결과(실제 GPU Intel Iris Xe, D3D11): 추첨 중 60fps(p50·p95 16.7ms). SwiftShader는 p95 367ms로 느리지만 watchdog(2700+1200ms)로 원문까지 도달. 진입 첫 프레임이 어둡게 보인 것은 의도된 0.24초 페이드인. 쪽지 15개는 3D·SVG 모두 `data-note-count=15`로 병 안에 그려짐(스크린샷 `03-rediscover.jpg`).

## 6. 테스트 결과

| 명령 | 결과 | 비고 |
|---|---|---|
| `npm run check` | PASS | syntax·contrast·design·popups·logic·drafts·entry·archive·glyph·motion·build·secrets |
| `npm run test:auth` | PASS 45/45 | |
| `npm run test:glass-lab` | PASS (node 6/6, Playwright 6/6) | |
| glass-integration (`playwright.glass-integration.config.ts`) | PASS 13/13 | 고정 시계 수정 후. 설정의 `VITE_GLASS_3D=1 …` 접두 문법은 Windows cmd에서 실행 안 됨 → 같은 명령으로 직접 빌드 후 preview만 하는 임시 설정으로 실행(Linux CI에선 그대로 동작) |
| `npm run test:journey` SwiftShader | PASS 10/10 | |
| `JOURNEY_GPU=1 npm run test:journey` | PASS 10/10 | |
| `npm run test:e2e` (CI=1) | 115 PASS · 3 FAIL · 1 SKIP | 3건 모두 **PR #45 원본(8c2c0b7)에서도 동일 실패**: ① collection-geometry가 저장소 밖 `review/다정록-검수.html` 파일을 요구, ② rediscover-motion이 PR #43 이후 7개 쪽지 배치에서 2번 쪽지가 움직인다고 가정, ③ settings-seed 푸터가 클릭 뒤 프로그램 `focus()`에 `:focus-visible`을 기대(헤드리스 특성). 이번 변경과 무관, 수정하지 않음 |
| `npm run test:firebase` / `test:draft-sync` (Emulator) | NOT_RUN | 서버·인증·저장 코드를 바꾸지 않았고 cherry-pick한 `971a435`는 PR #36에서 Emulator 검증된 커밋. 필요 시 재실행 |
| `npm run test:entry:e2e` / `bundle:ait:review` | NOT_RUN | `.ait` 번들은 이번 범위 밖 |
| 앱인토스 Android/iOS WebView 실기기 | NOT_RUN | 자동 테스트 통과를 실기기 성공으로 보지 않는다 |
| Vercel Preview | BLOCKED | Vercel 연결 계정에 이 프로젝트 팀 범위 권한이 없어(403) 프로젝트·환경변수·인증 설정을 확인할 수 없음. 안전 확인 전 배포하지 않음 |

반응형: 320·390·430px × 글자 100%·200%에서 홈·꺼내보기·도감·설정 가로 넘침 없음. 320px·200%에서 하단 탭 ‘꺼내보기’ 라벨이 두 줄로 꺾이고 홈 툴바가 두 줄이 됨(P3).

영상(로컬, 커밋 안 함): `artifacts/journey/video/` — 첫 방문→첫 저장, 눈꽃 성장, 3D 추첨·재추첨, 쪽지 15개·SVG 대체.
스크린샷: 이 폴더의 `journey-2026-12-08/*.jpg`, 전체 원본은 `npm run test:journey` 후 `artifacts/journey/`.

## 7. 남은 과제

**출시를 막는 문제**
- 3D 유리병 실기기(저사양 Android, iOS) 성능·발열·컨텍스트 손실 미검증 → `VITE_GLASS_3D`는 계속 OFF가 기본.
- 눈꽃 worker 로드 실패 시 6초 공백(4절 3) — Toss WebView에서 확인 필요.
- 약관·개인정보 처리방침 공개 URL 미설정: 설정의 법률 화면은 ‘준비 중’ 안내만 보인다(의도). 법률 검토 전 게시 금지.

**미적 결정이 필요한 항목 (임의 확정하지 않음)**
- A. 1일차 눈꽃 크기: 지금처럼 작게 시작(연구 배율) vs 초반 며칠은 무대를 확대해 보여 주기.
- B. 3D 쪽지가 펼쳐진 뒤 원문 카드 색(--paper)으로 바뀌는 순간의 색 전환(의도된 V10 방식) 유지 여부.
- C. 320px·200% 글자에서 하단 탭 라벨 줄바꿈 허용 여부.

**운영 반영 전 추가 검수**
- `npm run test:firebase`, `test:draft-sync`(Emulator) 재실행, `.ait` 샌드박스 번들 QR 실기기.
- 기존 실패 테스트 3건 정리(위 표).
