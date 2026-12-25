# Claude Code — 다정록(Dajeongrok) 프로젝트 진입점

**이 문서와 AGENTS.md는 함께 적용된다.** 제품·그래픽·데이터·사용자 보안의 2026-12-01 후속 결정은 아래 세 개의 핸드오프 문서를 우선하며, 과거 문서의 제안/연구 상태는 자동으로 확정되지 않는다.

## 지금 수행할 작업

**실행 원문:** `docs/prompts/46_Claude_Code_Full_Product_Graphics_Backend_Audit.md`

**2026-12-01 신규 Firebase 프로젝트:** 사용자가 기존에 생성한 `dajeongrok-a5f49` (https://console.firebase.google.com/project/dajeongrok-a5f49/overview). **별도 신규 Firebase 프로젝트 생성 금지.** 프로젝트 내부 서비스 상태는 아직 미검증. Claude Code에서 **공식 Firebase plugin/MCP + Firebase CLI**로 올바른 Google 계정 권한을 읽기 검증하고, 실클라우드 쓰기 전에 Emulator/Rules 테스트. 상세: `docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md`. Project ID는 공개 식별자지만 로그인 토큰·mTLS·service-account는 비밀. **사용자 승인 없이는 Firestore DB 생성/리전 결정, Blaze 업그레이드, Firestore Rules/Functions 배포, 실제 기록 생성/삭제 금지.**

진행 전 순서:
1. `gh auth status`, `gh api user --jq .login`으로 **현재 쓰기 계정이 EunseongOH인지 반드시 확인**. 다른 GitHub 계정이라면 쓰기 전에 올바른 계정으로 전환. `git status --short`, `git branch -avv`, `gh pr list --repo EunseongOH/praise-diary --state open`으로 로컬 변경·stacked PR 확인. `main`은 현재 최신 기능을 모두 포함하지 않는다. **리뷰 기준은 `fix/ait-snowflake-motion-full-qa` (PR #15), 새 문서 브랜치는 그 위**.
2. **`docs/handoff/43_Product_Decisions_2026-12-01.md`**: 제품 정책/디자인/확정·미정.
3. **`docs/handoff/44_Full_Flow_Graphics_QA_2026-12-01.md`**: 모든 화면, 0~15일 입력 글자, 모션, 수정·삭제·스냅샷 검수.
4. **`docs/handoff/45_Backend_Integration_Security_Cost_2026-12-01.md`**: Toss 인증 PoC, Firebase/Supabase 중립 Repository, 사용자별 접근, 읽기 비용/복구/삭제.
4a. **`docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md`**: 실제 Firebase 프로젝트 식별, 공식 Claude Code MCP 플러그인 설치, Emulator/보안 검수/명시적 승인 게이트.
5. `design-system/labs/dajeongrok/foundation/v11-diary-row-rules.md` (도감 B 연속 2열 결정), `v13-native-popup-rules.md`, `src/styles/tokens.css`, `docs/spec/41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md`.
6. 자동화는 **실제 사용자 앱 플로우와 fake fixture**로 할 것. 단순 Canvas painted 검사만으로 성공이라고 주장하지 말 것.

## 불변 제품 결정

- **작품 성장·글자 반영의 최신 확정은 `docs/handoff/48_User_Decisions_Artwork_Growth_and_Glyphs_2026-12-01.md`**: 눈꽃은 중심→바깥, 이후 작품은 모양에 맞는 방향. 본문 글자는 모두 작품에 쓰일 후보이며 전부 보일 필요는 없다. 눈꽃은 1일차부터 일부 글자가 움직인다.
- 다정록은 **혼자 쓰는 개인 비공개 칭찬일기**가 MVP. 이용자의 **실제 본문 글자**가 월별 살아있는 타이포 작품을 구성한다. 질문/회고/다른 유저 원문/프리뷰 가상 기록이 실제 사용자 작품에 섞이면 P0 실패.
- **동일 날짜 복수 편**: 고유 날짜 1일만 인정하지만 **모든 본문 글자**가 원천이 된다. 작성·수정·삭제 후 홈/저장화면/도감 카드/월별 상세/핀치 확대/스냅샷이 일치해야 함.
- **12월 눈꽃** 실제 렌더러 준비 / 12월 목표 **15일 확정**(targetDays:15, 2026-12-13 사용자 결정) / **1월 붉은 양과 해**: 렌더러를 앱에 연결(2026-12-24, `feat/january-2027-artwork`, `2027-01/sheep-v1` ready). 움직임 M7·색 C7·16일 이후 공전·저장 문구 「포근한 양털」·양 그림 **확정**(2026-12-25 사용자 결정), 실기기·토스 웹뷰 미검수, 새 번들 검수 전에는 운영 앱에 나오지 않음 / 2월+ 미정.
- 2026-11-27 모션 테스트는 **샌드박스 연구 6장면**을 검수했다. 실제 이용자 본문↔모든 화면 렌더·메모리·실기기는 미검수. 실제 모든 화면의 가시 텍스트와 모션까지 점검.
- **2단계 스냅샷**: 실제 목표 달성 최초 1회 milestone / 월마감 때 변경된 것이 있으면 final. 일기 수정·삭제 후 파생 이미지도 무효화·재생성. 도감은 경량 이미지, 상세 클릭 때 원문·큰 작품.
- 개인 일기 본문 **영구 저장은 아직 미연결**. `src/data/store.ts`는 sessionStorage 디자인 리뷰이고, `DiaryRepository`/Toss 인증 코드는 추상화·모의 테스트 단계. 실 데이터 저장/보호를 **완료로 보고 금지**.
- Toss 고유 appName=dajeongrok, 비게임. 모든 server secret/private key는 클라이언트·공개 GitHub에 넣지 않음. 실제 사용자가 아니면 테스트용 가상 계정·가상 기록만. 
- 다크 퍼플, 공통 토큰/컴포넌트, 2열 도감 B, 핀치만 지원(화면 +/- 버튼 없음), 44px+ 터치, 접근성, 커스텀 Popup. 임의 제품 리디자인 금지.
- 날짜 경계 **기본 00:00 + 03:00 사용자 선택 가능**(사용자 선호는 별도), 작성 중 날짜 보존. 진짜 유예시간·공급자 선택 등 미정 정책을 임의 결정 금지.

## 실행·안전·보고

- 가능한 코드/테스트부터 실제 수정하고 별도 브랜치/작은 커밋·Draft PR로 제출. **무단 main/develop merge, force push, reset/clean, Vercel 배포, 앱인토스 프로덕션 검토 요청 금지.**
- `npm ci`, `npm run check`, `npm run test:e2e`, `npm run test:ait`, `npm run bundle:ait:review` 및 동일 dist Canvas/motion smoke, 실제 SDK QR 실기기 테스트는 별개로 기록.
- Firebase/Supabase 설정은 실제 Toss 서버 mTLS auth-code 검증·소유자별 Rules/RLS·비용/법적 정책을 거쳐야 함. 인증서/클라우드 접근 권한이 없으면 mock/emulator만 구현한 뒤 **BLOCKED** 표기.
- 리포트는 각 항목 **PASS/FAIL/BLOCKED/NOT_RUN** 및 실행 명령·증거·commit·남은 P0. 브라우저/CI 통과를 모바일 WebView 성공으로 포장하지 말 것.

**사용자와의 설명/PR은 한국어 중심으로 간결하고 검증 근거를 첨부.**
