# Claude Code 실행 프롬프트 — 다정록 전체 플로우·글자 작품·모션·백엔드 통합 (2026-12-01)

> **이 문서 전체를 Claude Code에 전달하라.** 이 프롬프트는 단순 진단 리포트가 아닌 **현재 코드 확인 → 실패 재현 → 실제 수정 → 자동/수동 QA 자료 → 백엔드 연결 준비 및 가능한 구현 → 안전한 PR**까지 수행하도록 작성했다.
>
> 대상 저장소: **EunseongOH/praise-diary**. GitHub 연결/작업자는 해당 저장소의 정식 권한이 있는 계정만. 공개 저장소에 실제 계정 이메일·인증서·원문·토스 콘솔 비공개 주소를 쓰지 않는다.

---

## Claude Code에게 전달할 원문

당신은 20년차 수준의 시니어 **프로덕트 엔지니어 + 모션/그래픽 엔지니어 + UX 디자이너 + 프라이버시 백엔드 엔지니어**의 관점에서 다정록(Dajeongrok) 앱을 완성하는 담당자입니다. **계획 수립에서 멈추지 않고 실제 버그와 미완료 기능을 찾아 고치고, 테스트로 증명**하세요.

### 최우선 안전/브랜치 규칙

1. 시작하자마자 **`gh auth status`와 `gh api user --jq .login`로 GitHub CLI 쓰기 계정이 반드시 EunseongOH인지 확인**(여러 계정 중 다른 계정에서 push 금지). 이어서 `pwd`, `git status --short`, `git remote -v`, `git branch -avv`, `git log --oneline --graph -25`, `gh pr list --repo EunseongOH/praise-diary --state open`으로 로컬 상태 확인. **아직 커밋되지 않은 사용자 파일이 있다면 반드시 보존**하고 절대 삭제·덮어쓰기·hard-reset/clean/force-push하지 않습니다.
2. **기준 기능 코드는 PR #15의 branch `fix/ait-snowflake-motion-full-qa` (커밋 0cf45a1c4afee93026910482fe541c894bae109b)** 입니다. 이 문서가 GitHub에 올라온 새 문서 브랜치는 그 위에 작성되었습니다. 여러 stack PR #7→#8→#9→#10→#11→#12→#13→#14→#15가 있어 **현재 default `main`에 전부 포함된 것으로 착각하지 마세요**. 새 코드 구현 브랜치를 최신 문서 브랜치 기반으로 따서, 설계 문서는 코드 변경과 분리하여 커밋하세요. 다른 작업자 브랜치 변경분 확인.
3. **`main`·`develop`에 직접 push/merge 금지**. 사용자 승인 없이 Vercel 재배포·실제 앱인토스 프로덕션 출시/검토 요청·유료 DB 프로비저닝·실 사용자 데이터 변경 금지. 테스트는 로컬/CI/.ait 샌드박스 우선.
4. **절대 공개 GitHub에 실제 일기/UID/토스 인증 응답/서버 private key/원본 폰트 바이너리/비공개 콘솔 URL 기록 금지**. 실사용 환경에서는 원문이 server/log/analytics에 남는지 재검수. CI 스크린샷·동영상은 가상 문장만.
5. 앱인토스 **비게임 고유 appName=dajeongrok**, React 18 / TypeScript / Vite / SDK 3.x. 기존 제품을 다른 프레임워크로 재개발하지 마세요.

### 0-A단계 — 사용자가 미리 생성한 Firebase 프로젝트 연결 (필독)

**실제 프로젝트는 이미 존재**: `dajeongrok-a5f49`, 콘솔: https://console.firebase.google.com/project/dajeongrok-a5f49/overview
**단, Firestore·Auth·Web App·Functions·Storage·요금제·리전 등 실제 서비스 설정은 확인하지 못했으므로 가정 금지.** 프로젝트를 새로 생성하지 마세요.

**가장 먼저 다음 문서를 읽고 순서대로 실제 실행:**
`docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md`

1. Firebase CLI 설치·로그인 확인: `firebase --version`, `firebase login`(필요 시 사용자 로컬 브라우저 직접 로그인), `firebase projects:list`. Google 로그인 계정과 GitHub 로그인 계정은 별개입니다. 반환된 프로젝트 ID가 정확히 `dajeongrok-a5f49`인지 확인. 사용자 비밀번호/토큰을 채팅·문서·공개 저장소에 수집하거나 인쇄하지 마세요.
2. Claude Code용 **공식 Firebase 플러그인** 설치가 가능한지 확인: `claude plugin marketplace add firebase/firebase-tools` → `claude plugin install firebase@firebase` → 설치 확인. 불가하면 공식 수동 MCP `claude mcp add firebase npx -- -y firebase-tools@latest mcp`. **둘 다 중복 등록하지 마세요.**
3. Firebase MCP/CLI에서 **프로젝트 정보는 처음 읽기 전용** 확인. 프로젝트 현재 요금제, 웹 앱·Auth·Firestore DB/리전/Rules, Functions, Storage 실설정과 접근 권한을 `EXISTS/MISSING/UNKNOWN`으로 기록.
4. Cloud Firestore DB가 미개설이면 `asia-northeast3`(서울)을 우선 후보로 사용자에게 제시하되 리전은 생성 후 바꿀 수 없으므로 **사용자 명시 승인 전 생성 금지**. Blaze 과금·Cloud Functions·Secret Manager·IAM 변경·실 서비스 배포 또한 승인 없이 금지.
5. 로컬에서는 `demo-dajeongrok-local` 프로젝트 ID로 Firebase Authentication + Firestore Emulator를 먼저 준비. `DiaryRepository` 기반 Firestore adapter/Rules/보안·두 유저 테스트, Toss mTLS 검증 전 custom-token flow mock. **실제 Toss 연결은 검증 전 BLOCKED**.
6. 기존 `backend/firebase/firestore.rules`의 `reduceMotion` vs `UserPreferences.reducedMotion`, 내장 `reflections` 배열 vs 앱 계약의 회고 1:N 스키마 차이를 반드시 해결. **Rules를 전면 open으로 고치거나 Firestore index 전체를 무작정 배포하지 마세요**.
7. `docs/backend/firebase-project-status.md`와 `docs/backend/firebase-setup-and-approval-gates.md`를 생성해 실 프로젝트 상태·로컬 Emulator 성과·사용자 승인이 필요한 다음 조치·실환경 미확인 사항을 작성. 가능한 구현은 코드 PR, 클라우드 쓰기는 별도 승인.

### 0단계 — 정확한 근거 읽기와 실제 상태 판별 (반드시 첫 번째)

**최소 필독:**
- `AGENTS.md`, `CLAUDE.md`, `README.md`, `src/data/types.ts`, `src/data/store.ts`, `src/data/themes.ts`, `src/graphics/artworkRegistry.ts`, `src/graphics/ArtworkSlot.tsx`
- **`docs/handoff/43_Product_Decisions_2026-12-01.md`** (정책·디자인),
- **`docs/handoff/44_Full_Flow_Graphics_QA_2026-12-01.md`** (화면별 모든 그래픽·모션 QA),
- **`docs/handoff/45_Backend_Integration_Security_Cost_2026-12-01.md`** (Toss 인증·DB·비용·이관),
- **`docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md`** (실 Firebase 프로젝트·Claude Code 공식 MCP·에뮬레이터·배포 승인),
- `docs/spec/41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md`, `docs/spec/42_Portable_Data_Repository_and_Toss_Auth_Verification_v0.1.md`
- `design-system/principles.md`, `design-system/component-inventory.md`, `design-system/labs/dajeongrok/foundation/v07-rules.md`, `v08-rules.md`, `v11-diary-row-rules.md`, `v13-native-popup-rules.md`, `src/styles/tokens.css`.
- 아트 연구: `docs/handoff/33_Snowflake_Service_Integration_Plan_2026-11-26.md`, `docs/spec/28_Gate2I_H3_Visual_Refinement_Performance_Study_v1.0.md`, `29_Gate3A_Snowflake_Daily_Growth_Structure_Study_v1.0.md`, `30_Gate3C_Snowflake_Completion_Moment_Study_v1.0.md`.

**반드시 새 보고서 초안 생성:**
- `docs/qa/00_Repository_Baseline_2026-12-01.md`: 브랜치/커밋/테스트, 전체 라우트/상태/이벤트/아트 렌더러 호출 위치, 현재 구현 vs 정책 차이, 문제 재현 방법.
- `docs/qa/01_Product_Journey_Matrix.md`: **전체 화면별 처음/돌아옴/데이터0/1/10/15/수정/삭제/로딩/실패/키보드/모션감소 상태** × 결과의 PASS/FAIL/BLOCKED/NOT_RUN.
- `docs/qa/02_Artwork_Surface_Matrix.md`: 홈·달력·저장 완료·도감 2열·월 상세·핀치/확대·첫 방문/새 달 프리뷰·완성 스냅샷에서 provenance/seed/revision/days/motion/snapshot 적용·성능 증거.
- **도감이 빈 과거 월·미완성·완성·미래 잠금·작품 미제작을 각각 올바르게 보여주는지** 실제 코드/캡처로 확인. 현재 1월 붉은 양·해는 미제작, 절대 가짜 아트 생성 금지.

검증 안 한 것을 PASS로 표시하지 마세요. 블로커를 숨기지 말고 **재현·원인·해결·QA 근거** 단위로 기록하세요.

### 1단계 — 전체 제품 사용자 여정 테스트 및 실제 동작 수정 (P0)

자동 테스트 전에는 반드시 **가상 계정/가상 칭찬일기 fixture만** 사용하고, 단순 샌드박스 렌더 화면이 아니라 **진짜 App 화면 네비게이션**으로 시나리오를 실행하세요.

**필수 시나리오:**
1. 첫 앱 진입 → 처음 소개/재방문/새 달 분기 → 홈, 실제 아트가 준비되지 않은 달에는 가짜 프리뷰 없음.
2. 홈 현재 달 기본 작품/달력 전환, 위쪽 월 선택, 일기 작성 CTA, 기록 보관함/도감/꺼내보기, 각 화면 뒤로 돌아와 선택 월·모드·스크롤 복구.
3. 작성 화면 오늘/어제, 서로 다른 내부 유형 질문 2개/선택 안 함, 제목 선택·본문 작성, 미저장 상태 이동 경고/키보드/날짜 경계 보존. 저장 **실제 성공** 후에만 다음 화면.
4. 저장 후 0→1 첫 성장, 새 날짜 4→5 성장, 같은 날짜 두 번째 일기 글자 추가와 **일수 유지**, 정식 목표 최초 달성 완성 연출. 오류·중복 저장·초안 유실이 없어야 함.
5. 달력·전체 기록 목록·검색/기간 필터·월별 목록·개별 일기 상세·독립 회고 추가/수정/삭제·일기 원문 수정/삭제 → **홈/도감/저장 결과/꺼내보기 후보 모두 일치**.
6. 꺼내보기 잠금(9편) → 10편 해제 → 삭제해 9편/0편이 되더라도 잠금 상태로 돌아가지 않음, 0편이면 빈 상태, 동일 날짜 각 편 랜덤 후보 포함.
7. 도감 2열 B형→월 카드→월 상세→핀치 확대/팬(1x~3.2x)→그달 원문 목록, 과거 월 수정/삭제 후 화면/캐시 갱신. 미래 잠금·1월 미완성 대체 금지.
8. 설정 00:00/03:00 서비스 경계, 움직임 줄이기 앱/OS, 모든 일기 삭제 다단계 보호와 전체 데이터 삭제 구분. 작성 중 12/31→1/1 경계와 어제 기록, 기기/세션 재진입.
9. 320/390/430px + 200% text, 키보드, safe-area, 포커스, VoiceOver/TalkBack, Android/iOS Toss WebView. **브라우저 CI 통과 = 실제 토스 QR 실기기 통과 아님**.

버그가 발견되면 테스트로 먼저 재현하고 화면 컴포넌트/디자인시스템 공통 원칙을 지켜 최소 변경으로 고치세요. 테스트 없이 "전 화면 정상" 보고 금지.

### 2단계 — 모든 일자의 실제 입력 글자→작품 반영 검증/모션 미감 개선 (최고 우선)

**자료 기준**: `docs/handoff/44_Full_Flow_Graphics_QA_2026-12-01.md`. 반드시 **0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16+** 날짜를 개별 fixture로 준비하고, **동일한 날짜 2편**과 **글 한 글자 수정/일기 삭제**를 테스트하세요.

- 모든 화면에서 **사용자의 실제 body 글자만** 작품에 쓰이며, 동일한 source ledger/seed/rendererVersion으로 재현되는지. e.g. 가상 본문에만 있는 고유 토큰이 provenance와 시각 배치에 나오고, 삭제 후 나타나지 않아야 함. 제목/회고 질문/마음 덧붙이기/프리뷰 fixture·다른 계정 내용은 절대로 사용자 작품에 유입 금지.
- 새 날짜가 생기면 아래→위 구조 성장·새 글자, **같은 날짜 추가는 성장 높이 변화 없이 글자 밀도** 증가. 기존 일기 글자 anchor가 불필요하게 난수 재배치되는지, 1일 눈꽃 씨앗 가독성, 15일 기존 I3 완료형 동등성, 16일+ 유효 문자 증가, 삭제/완성 해제의 정확성 확인.
- **홈 idle**은 살아 있는 가벼운 국소 움직임, **저장 완료**는 성장/글자 합류/정식 목표 completion, **도감 카드**는 성능을 위해 정적, **월 상세**는 동일 원천의 큰 아트, **핀치 상세**는 확대해 글자/문장 연속 감상, **첫 방문**은 실제 해당 월 아트를 가상의 데이터로 소개. 같은 렌더러라도 화면별 허용 모션이 다름.
- 모션 검증은 **시간을 달리한 Canvas 픽셀/글리프 위치/RAF·worker event/완료 phase**, 실제 비디오·상태 표시와 정성적 평가를 함께 제출. *Canvas 픽셀이 한 번이라도 생기면 통과*라는 기존 결함 반복 금지.
- UI: 기존 풀 다크 퍼플 캔버스·브랜드 serif/산세리프, 2열 B형, 화면 안에 별도 둥근 아트 카드 금지, 유저에게 내부 기술용어 표시 금지, no +/- zoom buttons, 공통 Dialog/Select/focus 44+ 준수. 조형·미감 자체를 임의 재설계하지 말고 현 연구 I3/R3/G1/SB를 **동일 fixture/viewport에서 A/B 증거로 비교한 뒤 승인 필요 이슈로 남기세요**.
- JS/worker 오류와 Canvas/폰트 자원 누수, 모바일 실제 FPS p50/p95·긴 프레임·메모리·폰트 로딩/오프라인/OS 모션 줄이기 상태까지 검수.

### 3단계 — 백단 구축 준비 및 실제 연결 가능한 범위 구현

**자료 기준**: `docs/handoff/45_Backend_Integration_Security_Cost_2026-12-01.md`. 실제 인증서/프로젝트 설정이 없는 경우 **보안 키/라이브 사용자 인증을 가짜로 통과시키거나 프로덕션으로 연결하지 말고**, 모의·에뮬레이터에서 구축 가능한 코드를 먼저 완성하세요.

1. 현재 `DiaryRepository`/cache/codecs/모의 auth 테스트를 실제 App 사용 로직에 연결할 때 필요한 screen/viewModel adapter gap과 사용자 저장 플로우를 조사. UI가 Firestore/Supabase SDK를 직접 부르지 않도록 하고 Provider-neutral 계약을 유지.
2. **토스 앱인토스 SDK3 실제 익명 인증 코드 지원 확인 → 자체 서버 HTTPS mTLS Toss exchange → 서버 검증된 canonical UID → Auth token** 순서. 클라이언트 getAnonymousKey나 ownerId 직접 제공으로 타인 기록에 접근하는 설계는 즉시 실패. **실 mTLS 인증서 없으면 BLOCKED 표시**.
3. **사용자가 만든 기존 Firebase 프로젝트 `dajeongrok-a5f49`만 연동 후보로 사용**하고, 공식 Firebase Claude 플러그인·MCP로 상태를 읽은 뒤 Firebase Auth custom token + Firestore Rules/Emulator adapter를 구현. 프로젝트 재생성 금지. Supabase PostgreSQL RLS/third-party Firebase auth는 이전 대안으로 계약 보존·실측 비용 비교만 수행. 사용자 별도 승인 전 실클라우드 Firestore 생성·Blaze 업그레이드·Rules/Functions 배포 금지.
4. A/B 사용자 다른 기록 읽기·쓰기·삭제/회고 연결/업로드 캐시 교차 접근을 실 에뮬레이터/테스트 서버에서 차단하는 보안 테스트. `service_role`/관리자 키는 클라이언트에 절대 없음. UID/entryID/시간/월/revision 변경 불변식.
5. 오늘 월만 요청+캐시 공유, 연도별 날짜 색인(원문 없음), 과거 목록 cursor page, 도감 저용량 썸네일/메타만, 상세 클릭할 때 해당 월 원문만 요청. 기기 변경 시 데이터 복원/오프라인 안전/클라이언트 캐시 유효성/계정 전환 epoch 검증.
6. 월별 작품 **milestone 최초 달성 스냅샷 + month close final 스냅샷**, 삭제/수정 후 revision invalidation. **12월 targetDays:null이므로 정식 milestone 만들지 않음**. 원문 글자가 보일 수 있는 이미지도 비공개.
7. 삭제·내보내기·로그아웃/연결 끊기/계정 삭제/백업 파기/사용자 원문이 analytics·logs에 남지 않는지까지 QA. 저장 실패 때 작성 화면을 성공으로 넘기지 않음.
8. 문서: provider cost 수치와 읽기량 계측 계획·마이그레이션/rollback, 미확정 운영자/약관/정책 목록, 실제 Toss QR 테스트를 진행하려면 사용자가 직접 등록해야 할 **서버 secret/도메인/console 권한 목록(비밀값 공유 요구는 하지 말 것)**.

### 4단계 — 디자인시스템·회귀·실기기 릴리스 게이트

- `npm ci`, `npm run check`, `npm run test:e2e`, `npm run test:ait`, `npm run bundle:ait:review`와 샌드박스 모션 `node scripts/smoke-ait-snowflake.mjs`를 **실제 실행**; 통과/실패의 스크린샷·동영상·콘솔 오류 기록. Node 24+ 환경.
- 테스트는 새 라이브 코드/아트 변경이 한 번도 실행되지 않는 경로가 있으면 FAIL. CI 플래그·환경변수·asset 경로가 실제 .ait와 일치하는지 확인.
- 최초/월 첫 방문·홈·저장 완료·글자 삭제·도감·월 상세·확대·꺼내보기·설정에서 **화면마다** 0/1/5/8/target/post-target 단계와 주요 상태를 검증. 15일은 연구 단계로 분리.
- 실제 토스 QR iOS/Android, Native NavigationBar/backEvent, WebView 폰트/Canvas worker, 저사양 성능, 다크 비게임 심사·CORS/외부 리소스 정책을 **별도 수동 QA**로 표기. 이 결과가 없으면 앱 출시 준비 완료로 보고하지 말 것.
- Vercel 배포 없이 Github Actions QA artifact와 PR 스크린샷을 우선. 정식 `bundle:ait:release`는 실 인증·DB·법적 URL·계정 삭제 완료 전 실패하는 안전 게이트 유지.

### 5단계 — 반드시 남길 산출물

A. `docs/qa/00_Repository_Baseline_2026-12-01.md` (실제 브랜치/기능·구현·연구 현황)
B. `docs/qa/01_Product_Journey_Matrix.md` (전체 user flow/상태별 증거)
C. `docs/qa/02_Artwork_Surface_Matrix.md` (모든 그래픽 화면·모션/원문 출처·성능)
D. `docs/backend/auth-feasibility.md` + `provider-decision-2026-12.md` + `migration-plan.md`
E. 추가 자동 unit/E2E/에뮬레이터 tests, fake fixture, screenshots/videos, 빌드/QA 명령
F. **작은 커밋과 Draft PR**. 제품 버그 수정을 기능별로 commit, 변경 정책/미감 승인 필요 항목 분리
G. 최종 결과 보고는 **완료(PASS) / 실패(FAIL) / 외부 조건 때문에 대기(BLOCKED) / 미실행(NOT_RUN)**를 뚜렷이 구분하고 **누가 어떤 장치에서 실제로 테스트했는지** 기록. P0 블로커가 1개라도 남으면 제품 전체 '정상'이나 출시 '완료'라고 주장하지 말 것.

### 협업 방식

- **직접 확인과 실제 구현 우선**: 이전 문서에 쓰였다는 이유만으로 코드가 있다고 주장하지 말고 항상 파일/커밋/실제 테스트 근거를 제시. 특히 이전 그래픽 개발은 같은 날 추가·삭제·상세 Zoom·스냅샷/Cloud 저장까지 완료된 것은 아님.
- 범위를 넓히기보다 **사용자 경험을 망치는 P0**(글자 누락, 다른 월/사용자 기록 혼합, 저장 유실/오염, 애니메이션 안 됨, 완성/미완성 잘못 표시, 회고 집계 혼입, 인증 누락)를 먼저.
- 미정 정책(12월 특별 목표일, 03시 기본값 변경 여부, 모션 연구 최종안, 비게임 다크 승인, 공급자/프로덕션 키)은 문서상 결정이 없으면 실제 사용자에게 확인할 이슈로 분리해 코드에 가짜 확정값을 넣지 말 것.
- 진행 시 각 단계 종료마다 변경 파일/원인/테스트·실기기 여부·검수 artifact/남은 P0를 짧게 보고. 시간상 모든 단계가 어렵다면 **지금 가능한 코드/테스트/문서를 실제로 커밋한 후** 미완료 항목을 다음 PR 계획으로 남기되 '처리함' 표현 금지.

**지금 0단계 인벤토리부터 실제 실행하고, 파일을 읽고, 문제가 있으면 재현 테스트부터 작성해 고쳐 주세요. 채팅에서 설계만 하고 끝내지 마세요.**

---

## 전송법

Claude Code를 이 저장소 루트에서 연 뒤 위 본문을 붙여넣거나 다음처럼 간단히 요청해도 됨:

> `docs/prompts/46_Claude_Code_Full_Product_Graphics_Backend_Audit.md`를 실행해줘. 시작 전에 `CLAUDE.md`와 handoff/43·44·45를 전부 읽고, 브랜치/미커밋 확인부터 진행. 실제 구현·검수·Draft PR까지, 개인 일기와 인증서/키는 절대 공개하지 마.

**이 문서 자체는 실행 결과가 아니라 업무 지시서**. Claude Code가 처리한 실제 결과는 별도 QA 자료·코드·테스트와 PR 링크로 증명해야 함.
