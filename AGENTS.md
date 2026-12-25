# Praise Diary — implementation and design rules

1. Source of truth: `docs/spec/01_서비스_누적_PRD.md`, then the newest decision in `docs/spec/12_날짜설정_기록접근_특별목표_정책.md`. Preserve `[확정]`, `[제안]`, `[보류]`, `[검증 필요]` status in discussions; do not turn proposals into requirements by accident.
2. Read `design-system/principles.md` and `design-system/component-inventory.md` before editing UI. Read `src/content/copy.ts` before creating text.
3. Do not invent category chips, raw status codes, AI-style dashboard labels, sparkle tiles, giant progress bars, abundant decorative icons, purple gradients or generic pep-talk quotes.
4. The monthly typographic artwork is the hero. Calm UI chrome, consistent 8px-based rhythm, visible focus, >=44px hit targets and `prefers-reduced-motion`.
5. Reuse AppBar, BottomNavigation, PrimaryButton, TextAction, SegmentedChoice, Switch, InlineNotice, MonthTile, DiaryList, ConfirmDialog, GraphicArtwork. New components need a distinct user problem.
6. The default diary day rolls over at 00:00 KST and can be changed; do not retroactively move saved diary dates. Today + yesterday only for new entries; creation date and diary attribution date differ.
7. Count monthly progress with unique `entryDate`; letter rediscovery unlocks after 10 individual entries and remains unlocked if entries are deleted. List access is always available independently.
8. Notifications are FEATURE-GATED until Apps-in-Toss policy and template approval. Never send or promise unapproved reminders.
9. The current app uses example entries and sessionStorage for design prototype ONLY. Replace with authenticated backend before launch. Never log body text or send it to analytics.
10. Only commit code and safe fake examples; no auth keys, credentials, real journal text, unpublished sensitive user data or font files. The GitHub repository is currently public.

11. User-supplied reference palette (candidate only): `#B8D68A`, `#61AE72`, `#FFFFFF`, `#FAD89E`, `#A6C5D3`. Use semantic AA-contrast tokens, not raw pastel colors for normal text. See `design-system/color-system.md`.
12. Do not claim production completeness: sessionStorage and fake preview data are demo-only; `npm run build` has not yet been run successfully in the constrained environment.

13. **Immersive canvas requirement (2026-11-21):** Never wrap monthly artwork in a differently colored/rounded/bordered card. Home, saved animation, and graphic detail must share one uninterrupted page backdrop including app bar and nav. The prototype defaults to dark `#0C1111`. Do not quietly reintroduce a `hero card` while adding other screens. A light mode is acceptable only if the artwork remains visually continuous with the page.
14. Treat user-provided screenshots as composition references (full-bleed canvas, typography, spaciousness), NOT authorization to reproduce their product copy or artwork. Contrast: text ≥ 4.5:1, meaningful graphic-state strokes ≥ 3:1, with text progress redundancy.


## 타이포/아트 후속 기준 (v0.3)
- UI 타이포 토큰은 `design-system/typography.md`/`src/styles/tokens.css`를 우선 읽고 준수. 제목/원문 16px/보조 정보의 역할을 임의로 뒤섞지 않음.
- 폰트 SUIT Variable은 **후보**. 폰트/색을 임의로 최종 브랜드 결정처럼 사용하거나 장식적 세리프를 추가하지 않음.
- 월별 실루엣을 불투명한 ghost로 미리 모두 표시하지 않음: 글자는 **기존 날짜 수가 허용하는 아래쪽 영역 안에서만** 노출. 동일 날짜 추가 일기는 높이 유지. `design-system/graphic-growth.md` 참고.
- SVG 결과물은 규칙 검증용. 완성형 고퀄리티 그래픽이라고 표현하지 않음.

### 상징물 기반 타이포그래픽 아트 규칙 (v0.4)
- 여섯 갈래 눈꽃 글자를 화면에 무작위로 흩뿌리지 않는다. 각 글자의 기준각은 줄기 또는 가지의 접선과 일치해야 한다.
- 글자 진동을 만들 때 그룹의 자기 뿌리를 중심으로 ±0.3~1.3° 정도의 매우 느린 회전을 사용한다. 전역 흔들기, 독립적인 매 프레임 random jitter, 과장된 glow/spin은 금지.
- 눈꽃이 아래에서 위로 차는 고유 날짜 정책과 이미 찬 부분에만 글자가 추가되는 같은 날짜 정책을 지킨다.
- 사용자 색은 아직 후보이며, 디자인 심사 전에 그래픽을 '완성'이라고 표현하지 않는다.
- `design-system/illustration-motion.md`의 아트 QA와 남은 결함을 확인한다.

## 그래픽 상세 확대 UX v0.6
- 확대 기능은 숨겨진 선택 기능이다. 화면 위에 `+`, `-`, 배율 표시 등 조작 버튼이나 조작 힌트 문구를 추가하지 않는다.
- `GestureArtwork`에 핀치·팬 동작을 모아 구현하며, 아트 영역에는 윤곽 박스·툴바를 추가하지 않는다.
- 확대하지 않아도 감상/기록 조회가 가능해야 하며, 키보드용 대체 입력은 화면에 아이콘을 붙이지 않고 지원한다.

## Claude Code 협업·응답 언어 (2026-11-21)
- **사용자에게 전달하는 진행 보고, 질문, 최종 보고, 테스트 결과 설명, 미해결 문제는 모두 한국어로 작성한다.** 코드의 함수명/변수명, 터미널 명령, 원문 오류 로그, 외부 라이브러리 명칭은 원어를 유지해도 된다.
- 제품 정책·아트 디렉션·UI/UX 라이팅은 사용자가 ChatGPT와 먼저 합의한다. Claude Code는 확정된 명세의 구현·테스트를 맡고, 미확정 미적/제품 결정을 임의로 확정하지 않는다.
- 눈꽃 2.5D A/B 비교 작업 시 `docs/spec/19_눈꽃_2.5D_AB_Playground_구현명세.md`와 `docs/design/칭찬일기_눈꽃_아트디렉션_v1.0_제안.md`를 먼저 읽는다. A/B 결과는 디자인 실험이며 사용자 승인 전 실제 앱의 `GraphicArtwork`를 교체하지 않는다.
- Playwright MCP는 직접 브라우저 점검용, Playwright Test는 자동 재현 검사용, Chrome Performance는 렌더링 병목 진단용이다. 설치·테스트·측정이 실패하거나 미실행이면 한국어로 정확한 이유를 보고한다.

## 다정록 UI/UX 디자인 실험 보존 (2026-11-25)
- `design-system/labs/dajeongrok/README.md` 및 `DECISIONS.md`를 최신 UI 실험의 인덱스로 읽는다. 기존 앱 소스/그래픽 연구와 별도로 보존한 기록이며, 사용자 합의와 미확정 실험을 구별한다.
- `foundation/package-v03/`의 React/CSS 토큰은 통합 후보. 기존 앱 컴포넌트를 중복 생성하거나 승인 없이 덮어쓰지 않는다. SUIT는 이전 후보이며 최신 UI 기본 서체는 Pretendard, 브랜드/작품명은 고운바탕이다.
- 꺼내보기는 유리병 A·쪽지 A1·B 구도 및 안쪽 풀림, 4:3 원지, 어두운 편지지가 최신 방향. V6 재질은 사용자 검토 전 앱에 적용하지 않는다. 실제 기록/키/폰트 파일/워터마크 참조 이미지를 커밋하지 않는다.

## MVP 통합 브랜치 및 최신 UI 규칙 (2026-11-26)
- `main`은 검증된 기능 통합 브랜치. `feat/mvp-integration`에서 검수 후 main 대상 PR. 기존 연구 브랜치 보호. `docs/handoff/31_MVP_통합_작업기준_2026-11-26.md`를 먼저 읽는다.
- 월간 그래픽 렌더러는 통합 후 연결한다. 실제 아트워크 연구 소스는 변경하지 말고 `ArtworkSlot`을 화면 공통 계약으로 사용한다.
- 최신 디자인 규격은 `design-system/labs/dajeongrok/foundation/v05-rules.md` 및 `v04-rules.md`. 화면 구현 전 컴포넌트 인벤토리·역할·padding/gap/focus 규격을 확인하고 부족한 경우 공통 variant를 먼저 보강. 메뉴는 TextAction 대신 ActionMenu/MenuItem을 사용한다.
- 꺼내보기는 읽은 한 편을 음미하는 경험. 감상에서 다시 뽑기 버튼 제거, 닫힌 병으로 복귀. 오늘의 마음 덧붙이기는 MVP이며 달력/전체 목록/꺼내보기 공통 원문 화면에서 사용; 원본 일기와 별도 1:N, 성장/해제/추첨에 포함하지 않는다. V10 참고.

- 통합 앱의 실제 공통 조작 요소는 `src/components/ui.tsx`, `src/styles/components.css`, `src/styles/tokens.css`에서 관리한다. 새 화면에서는 raw textarea/input 스타일 또는 메뉴 패딩 재정의 금지. 필요한 variant를 공통 소스에 먼저 추가하고 `npm run check:design` 및 실제 브라우저 실측을 수행한다. 구문/정적 검사는 computed layout/접근성 검사를 대체하지 않는다.

- v0.6 검토안: `design-system/labs/dajeongrok/foundation/v06-rules.md`. 조작 영역과 시각 표면을 분리하며 CompactSelect, CalendarDay, WriterLayout 계약을 준수. 신규 역할은 기존 컴포넌트/외부 공식 디자인 시스템 조사와 내부/외부 간격 및 상태 명세·공통 소스·브라우저 검사를 한 변경 단위로 제출. 화면별 raw padding/negative margin 금지. A/B/C 작성 시안은 검수 전용이며 최종 승인 전 확정 아님. 전체 화면의 레거시 여백 검수는 지속.

- v0.7 검토안 `design-system/labs/dajeongrok/foundation/v07-rules.md`: 날짜/월 선택은 custom CompactSelect, 펼침 panel 자체 8px gap, 기록 목록 공통 row. 작성 A 확정; 목록 A/B/C 검수 전용, A 임시 기본. 신규 역할/간격/상태/실측 게이트 유지.

- v0.8 검토안 `design-system/labs/dajeongrok/foundation/v08-rules.md`: 질문 재추출과 선택 문장 별도 속성, 마음 개수 파생 표시 및 도감 정렬 제안. 기존 토큰/컴포넌트 재사용, 정책 승인 전 확정 금지.

- 도감 V02 원본 `design-system/labs/dajeongrok/collection/` 보존. 최신 실제 통합 규칙 `foundation/v09-collection-rules.md`; A/B는 검토안. 2열·공통 월 상세·미래 잠금·원본 기록 기반 일수 유지. 그래픽 렌더러는 후속, 임시 글자 그래픽/시연 fixture를 제품에 이식하지 않는다.

- v0.10 전수 코드 검토: `docs/handoff/32_design_system_audit.md`. 설정 row 12/8/48, section24/header8, switch/notification/shell 공통 토큰. 중복 CSS는 동등성 확인 후 제거. 현재 소스 검토와 실제 실측/실기 검증을 구분한다.

- v0.11 `foundation/v11-diary-row-rules.md`: 도감 B 확정, 목록은 독립 DiaryRow 조합만 사용. 제목/마음/날짜/표면/구분선 variant, 날짜·숫자 동일 line box 및 icon center. 화면별 행 CSS 금지. C 그룹에서 마음 개수만 메타 행에 표시하는 배치는 검토안.

- 기록 아카이브 E 및 검색/마음 필터/연도·월 탐색/복귀 승인, 즐겨찾기 제외. 구현 계획 `docs/spec/07_archive_implementation_plan.md` (v0.12 검토안, 수치/상태/데이터/검수). 기존 DiaryRow·도감 B·작성 A 유지. 검수는 실제 React 빌드와 동일 fixture 캡처만 사용. 검색어/원문/마음은 로그·분석·URL 전송 금지.

## 기록 아카이브 최종 UI 기준 v0.15 (2026-11-26)
- [확정] 기록 목록은 F안, 검색 헤더는 A 직선 언더라인형. 최신 명세는 `design-system/labs/dajeongrok/archive-f.md`. 이전 E안과 A/B/C 비교는 연구 이력이며 새 화면의 기본값이 아니다.
- 기본 목록은 월별 기록과 돋보기만. 검색 모드에서만 검색어/기간/마음 필터. 검색 결과는 평면 목록, 30개씩 더 보기, 검색/기본 목록의 독립 복귀 상태. 원본/마음/월간 성장 정책 유지, 즐겨찾기 제외.
- 모든 서비스 제공 팝업/검수 화면은 공통 커스텀 UI를 사용. `foundation/v13-native-popup-rules.md`와 `npm run check:popups` 준수. OS 키보드/권한창 및 보조기술은 예외.
- 검색 전용 plain 입력의 포커스는 직선 하단선 1→2px; 범용 outline field와 동일하게 강제하지 않는다. 텍스트 필터는 위치 고정, 선택 강조색+밑줄, 불필요한 달력/체크 아이콘 제거. 기간은 연·월 그리드. 44px 터치 영역 및 키보드 초점 유지.
- 사용자 검수용 독립 HTML은 비교 시안일 뿐 실제 React 통합 검증을 대체하지 않는다. 최신 커밋의 CI/build/E2E 성공 전 main 병합 금지. 검색어 및 일기/마음 원문은 로그·분석·URL에 포함하지 않는다.
- **[2026-12-06 v0.16 우선]** 검색 모달의 기간 필터와 결과 개수 표시는 없앴다. 검색은 서버(`POST /archive/search`)에서 제목·본문·덧붙인 마음을 찾고, 400ms 자동 검색, 30개씩 커서로 더 보기. `archive-f.md` v0.16과 `docs/spec/50`이 위 v0.15 문구보다 우선한다.

## 2026-12-01 Claude Code 통합 인수인계 (기존의 오래된 연구 지침보다 최신)
- **우선 참고:** `CLAUDE.md`, `docs/prompts/46_Claude_Code_Full_Product_Graphics_Backend_Audit.md`, `docs/handoff/43_Product_Decisions_2026-12-01.md`, `docs/handoff/44_Full_Flow_Graphics_QA_2026-12-01.md`, `docs/handoff/45_Backend_Integration_Security_Cost_2026-12-01.md`.
- 2026-11-27 PR #15 `fix/ait-snowflake-motion-full-qa`가 최신 기능 검수 브랜치. `main`에 PR #7~#15가 자동 병합된 것이 아니다. 실제 현재 브랜치/사용자 로컬 미커밋 파일 확인. 강제 reset/clean/merge/배포 금지.
- 상단의 예전 안내 중 `npm run build` 미검증, SDK 미연결, 눈꽃 렌더러 미연결, 도감 A/B 미선정, 전체 UI 배경 `#0C1111` 등의 **오래된 당시 상태**는 더 이상 현재 구현의 사실이 아닐 수 있다. 현재 `src/styles/tokens.css`(다크 퍼플)·`src/graphics/artworkRegistry.ts`·`apps-in-toss.config.ts`·최신 커밋·CI 우선.
- **도감 B형 연속 2열 확정**, 일기 아카이브 F안·검색 underline A, 공통 Popup v0.13 유지. 모든 그래픽 등장 화면에서 실제 본문 source ledger/날짜/시드/원문 revision/모션·완성·캐시 정합 테스트.
- **12월 목표 15일 확정(targetDays:15, 2026-12-13)**, **1월 붉은 양과 해는 앱 연결까지 완료(움직임·색 최종 선택 전, 새 번들 검수 전)**, 실제 월별 스냅샷·Toss 인증·클라우드 원본 저장 아직 미완료. 샌드박스 모션 CI를 실제 WebView/전체 제품 출시 QA로 오인하지 않음.

## 2026-12-01 기존 Firebase 프로젝트 (Claude Code 신규 필독)
- 사용자가 **Firebase 프로젝트 `dajeongrok-a5f49`만 미리 생성**했음. **재생성 금지**, 프로젝트 요금제/Firestore/Auth/Web App/리전/Rules/Functions 실제 상태는 아직 확인 전. `docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md` 우선.
- Claude Code 공식 Firebase plugin/MCP + Firebase CLI로 **명시된 Google 계정 권한의 이 프로젝트만** 확인. `firebase projects:list`의 반환 ID 검증; GitHub는 별개 `EunseongOH` 계정 확인. 실제 로그인 인증 정보는 공개하지 않음.
- **로컬 `demo-dajeongrok-local` Auth/Firestore Emulator에서 실사용자 없는 테스트 먼저**, 보안 rules/A·B 계정 분리/캐시/데이터 revision. 신규 DB 지역(서울 우선 검토)은 생성 후 변경 불가. 사용자 승인 없이 DB 생성/Blaze 과금/Rules·Functions 배포·실 데이터 조작 금지.
- Rules 초안 `reduceMotion`와 앱 계약 `reducedMotion` 차이, 회고 내장배열과 Repository 1:N 차이는 실제 adapter 구현 전 확정/테스트 필요. Firebase SDK를 화면 컴포넌트에 직접 분산 연결하지 않는다.

## 작품 성장 방향·글자 반영 범위·1일차 움직임 [2026-12-01 사용자 확정]
- `docs/handoff/48_User_Decisions_Artwork_Growth_and_Glyphs_2026-12-01.md`가 위의 "아래→위" 규칙보다 우선한다. 눈꽃은 중심→바깥으로 자라고, 이후 작품은 모양에 맞는 방향을 고른다. 본문 글자는 후보이며 전부 보일 필요는 없지만, 보이는 글자의 출처는 정확해야 한다. 눈꽃은 1일차부터 일부 글자가 움직인다.

## 초안 이중 저장·토스 인증 구현 현황 [2026-12-01]
- 신규·수정 초안의 기기+서버 저장은 **에뮬레이터 전용 빌드에서만** 동작한다. 기본 앱은 기기에만 저장한다. 결과와 결정이 필요한 항목은 `docs/qa/dual-draft-results-2026-12-01.md`를 본다.
- 화면에서는 `src/data/draftSync.ts`만 사용한다. 새 일기는 서버 API의 `commitEntry`로만 저장하며, Rules에서 클라이언트의 일기 생성을 다시 허용하지 않는다.
- 토스 mTLS 인증과 Secret Manager 절차는 `docs/backend/toss-auth-mtls.md`를 따른다. 인증서·키·`AUTH_UID_PEPPER`는 저장소와 `VITE_` 환경변수에 넣지 않는다. 커밋 전에 `npm run check:secrets`를 실행한다.
- 새 일기 날짜는 `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`를 따른다. 서버는 `userLifecycle.joinedAt`과 서버 시각으로 검사한다. **`joinedAt`을 바꾸거나, 없는 값을 현재 시각으로 채우지 않는다.** 화면의 '오늘'도 `DiaryBackend.now()`(서버 시각)로 계산한다. 결과는 `docs/qa/entry-date-window-results-2026-12-01.md`를 본다.
- **마감된 달의 작품에는 새 기록을 넣지 않는다**(`docs/spec/47_Past_Month_Diary_Artwork_Freeze_2026-12-01.md`). 마감 시점과 마감 후 수정·삭제는 `docs/spec/48_Artwork_Close_by_Day_Boundary_and_Edit_Correction_2026-12-02.md` 우선: 하루 경계에 마감하고, 경계는 서버 API로만 바꾸며, 작품에 들어간 글을 고치면 작품을 최신 본문으로 정정한다(이전 본문 보관 금지, 성장·완성 모션 없음). 작품과 작품 일수에는 `artworkEntries()`·`writtenDays()`, 달력·목록·검색에는 전체 기록을 쓴다. 두 값을 같은 변수로 합치지 않는다. 마감 여부는 서버만 정하며, Rules에서 클라이언트의 일기 수정을 다시 허용하지 않는다. 본문을 메모리에 보관하는 새 작품 렌더러는 `clearArtworkCaches()`에도 추가한다.
- `dist-draft-sync`는 누구나 임의의 이름으로 로그인할 수 있으므로 배포하지 않는다.

## 2027년 2월 작품 고르기와 시각 보정 [2026-12-25 사용자 확정]
- 한 달에 작품이 여럿이면 이용자가 하나를 고르고, **한 번 고른 작품은 바꿀 수 없다**. 고르기나 그 저장 실패가 일기 저장을 막아서는 안 된다. 화면에서 월 작품은 `themeFor(month, choices)`로만 찾는다. 상세: `docs/handoff/50_February_2027_Two_Artworks_2026-12-25.md`.
- 고른 상태는 테두리와 글자 굵기로만 보인다. 테두리 색이 이미 다르면 체크 아이콘을 더하지 않는다.
- **그래픽은 틀이 아니라 보이는 모양으로 가운데에 맞춘다.** 외곽 상자의 가운데와 밝기 무게중심을 재서 그 중간을 화면 가운데에 두고, 보정값은 작품마다 하나로 고정한다. 새 작품은 완성(15일) 상태에서 두 값을 재고 문서에 적는다.
- 동물·사람 형태는 얼굴 표정과 입체 명암을 넣지 않은 그림자형을 먼저 검토한다(달토끼에서 얼굴·명암안은 「무섭다」「징그럽다」는 평가로 제외).
