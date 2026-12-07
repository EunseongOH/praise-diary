# Claude Code 실행 지시 — 다정록 검색 서버 조회·캐시 고도화 (2026-12-06)

당신은 20년 경력의 프로덕트 엔지니어·서비스 디자이너·백엔드 보안 리뷰어 역할을 동시에 수행한다. **말뿐인 로드맵이 아니라, 코드를 실제 수정하고 테스트하고 검수 보고서와 Draft PR까지 제출**하라. 다만 실 Firebase 배포나 main 병합은 금지한다. 사용자에게 진행/결과를 **한국어**로 설명한다.

## 0. 작업 인수인계와 브랜치
GitHub: `EunseongOH/praise-diary`
- 최신 확인 기준: PR #33 `feat/firebase-live-readiness-20261205` HEAD `5220dc275c198b035be36bf84e90f600cbcf69c1` (2026-12-06 기준). 이후 새 PR/커밋이 있으면 비교하고 변경 충돌 보고.
- 명세 브랜치: `docs/archive-server-search-plan-20261206`. 여기에 본 문서와 **필수 상세 구현명세** `docs/spec/50_Archive_Server_Search_Implementation_Plan_2026-12-06.md`가 있다.
- 로컬 상태를 검사: `git status --short`, `git branch -vv`, `git log -5 --oneline`, `git remote -v`. 기존 미커밋 내용을 버리지 말고 별도 `git worktree`를 사용해도 된다. `reset --hard`, `clean -fd`, force-push 금지.
- **기능 브랜치는 명세 브랜치의 최신 커밋에서 새로** 생성하라(예: `feat/archive-server-search-20261206`). PR base는 작업 계보의 `feat/firebase-live-readiness-20261205`, 즉 PR #33의 헤드 브랜치로 한다. 명세 파일과 코드가 함께 검토되게 하라.
- 이 문서 전체보다 아래 **명세 50번이 더 상세하고 우선**한다. 반드시 처음부터 끝까지 읽고 `AGENTS.md`, `CLAUDE.md`(존재 시), `design-system/labs/dajeongrok/archive-f.md`, `docs/spec/07_archive_implementation_plan.md`, `src/content/copy.ts`, `docs/backend/live-approval-request-2026-12-05.md`, `docs/qa/firebase-live-readiness-2026-12-05.md`도 읽는다. 과거 명세의 기간 필터·결과 개수 규칙은 명세 50번으로 덮어쓴다.

## 1. 목표와 변경 금지
확정 UI: 아카이브 F안, 직선 언더라인 A 검색 헤더. 검색어가 없고 마음 필터가 OFF인 상태로 모달을 열면 **서버 전체 기록 본문을 불러오지 않는다**. 400ms 입력 중지 후 자동 검색, IME 조합 완료 후 검색, 30건씩 `더 보기`, 검색어+마음 존재 필터, 전체 기간 기본(검색 UI 연/월 선택 제거), 검색 결과 총개수/진행률 문구 제거. 기존 월별 목록·월 경로의 scopeMonth·검색 상세 왕복 복귀는 유지.

검색 대상: 일기 title/body 및 **연결된 덧붙인 마음 body**. 마음 존재 필터는 검색어 매칭과 별도 AND; OFF는 마음이 없는 기록만이 아니라 모든 기록. 검색은 문자 정규화 기반 literal substring (한글, 공백, NFC, 영문 casefold), 한 기록당 1결과, 기존 최신순 안정 정렬 유지. 사용자 인터뷰 없이 디자인을 임의로 변경하지 않는다.

마음 본문 검색을 완벽하게 수행하기 위한 Firestore 제약 때문에 속도 문제가 생길 수 있다. **결과 누락을 숨기거나 일부만 검색하고 '없음'이라고 속여서는 안 된다.** 측정 게이트 미달이면 Phase B를 별도 제안하되 충분한 테스트/보고를 수행하라.

**금지:** 실제 `dajeongrok-a5f49`에 쓰기, Google API/Secret Manager/IAM 변경, Firestore Rules·index 배포, Functions 배포, 외부 검색 제품 설치·유료 활성화, 토스 AIT 실배포, main 병합, 기존 사용자 데이터 조작. 앱이 토스 인증되지 않았다고 `sessionStorage` 데모로 fallback 금지. 기존 초안/휴지통/탈퇴/월간 작품·마감/날짜/복원/보안 규칙 훼손 금지.

## 2. 구현 수행 순서

### Gate 0 — 실코드 감사
현재 소스 `src/screens/ArchiveScreen.tsx` (`startSearch`, `onSearch`, `onCommit`, `filtered`, `more`), `src/screens/App.tsx` (`need('all')`, `loadArchivePage`, `archiveReturn`, `changes.current`), `src/data/backend.ts`, `src/data/connectBackend.ts`, `src/data/access/firestoreRepository.ts`, `src/data/access/draftGateway.ts`, `backend/drafts/draft-api.mjs`, `backend/functions/index.mjs`, `src/data/archive.mjs`를 차례로 읽고 **파일/함수별 수정 매트릭스**를 짧게 적은 뒤 구현. 현재 `main`을 최신으로 간주하지 말고 PR #33 계보를 기준으로 한다.

### Gate 1 — 테스트 가능 계약
`ArchiveSearchRequest`: `query`, `withReflection`, `scopeMonth?`, `cursor?`, `limit=30`. 응답: `items`(일기, reflectionCount, match 문맥), `nextCursor`. 특정 사용자·로그인 세대별 owner/epochs에 묶고, 검색어를 URL/query-string이 아니라 `POST /archive/search` JSON body에 넣는다. 유효성 검사, 응답 shape, 검색 범위, 인증 오류, request identity를 테스트부터 구현. 기존 페이지/전체 로드 API는 임의로 없애지 말 것.

### Gate 2 — 서버 정확한 검색
Firestore Standard는 범용 substring 검색을 기본 제공하지 않으므로, 우선 인증된 서버에서 안정 정렬된 일기를 작은 CHUNK로 읽고 title/body 검색. 마음 검색/마음 존재 조건은 관련 `reflections`을 **ID `in` 배치(최대 30IDs)**로 조회. 일기마다 N+1 금지. 정렬 보존, 중복 일기 제거, 제목/본문/마음 일치 문맥 우선순위 결정, 휴지통/탈퇴 제외.
30번째 결과에서 **마지막으로 실제 검사한 원문 일기의 위치**로 다음 커서 설정. 스캔 중간에 끊어도 다음 페이지가 일기를 누락하지 않게 구현. 서버 조회 상한·timeout·응답 바이트·rate limit은 보호하되 제한에 걸리면 명시적 search_limit 오류(완전한 '검색 결과 없음' 금지). 커서는 검색 조건/계정 epoch/범위에 맞지 않으면 거부. 초안·월간작품·Rules 데이터 보존. 서버 함수 기존 인증 패턴·서비스 계정/기밀 보호.

### Gate 3 — UI 및 세션 상태
검색을 열 때 기존 `need('all')` 호출 제거. 검색어/조건 변경 시 400ms debounce; IME compositionStart/End + Enter 동작 검증; 늦게 응답한 요청 무시/중복 inflight 통합. `ArchiveScreen`의 기본 목록과 검색 결과 목록·cursor를 별도 관리. 기간 Picker, `칭찬 N개`, `N/전체`, `N개 이상` 제거(아카이브 검색 모달만, 다른 화면까지 광범위 제거하지 말 것). 마음 필터만 켠 빈 검색어는 30건 filtered-only 요청. 무입력+필터 OFF는 모달 dim이고 전체 body 조회가 없다. 월 내 목록에서 검색은 기존 scopeMonth 적용. 에러/로딩/빈 결과를 분리하고, 더 보기 오류 시 이전 페이지 보존. 안전한 match highlighting과 `덧붙인 마음에서` 문맥. 기본 F안/언더라인 A/44px 터치·keyboard·시각 레이아웃 변경 최소화.

### Gate 4 — 캐시/복귀/동시성
검색어별 결과 캐시는 인증 세션의 인메모리만, 계정/epoch/필터/scope 기준 격리. `search 화면을 완전히 닫았다가 다시 열어` 동일 검색어 실행 시 **첫 페이지 서버 재조회로 최신성 검사**(추가 version 문서 조회 불필요). 검색 상세→목록으로 복귀하는 것은 동일 세션으로서 query·필터·로드된 페이지·scroll·row focus 복원. 쓰기/수정/삭제/복원/마음 변경 시 cache invalidation. 계정 변경/탈퇴시 캐시와 DOM private data purge, 오래된 응답 반영 금지. `App.state.entries`에 검색 결과를 잘못 섞어 기본 아카이브 완료/페이지커서가 변질되지 않도록 분리.

### Gate 5 — 자동검수 / 측정 / 결함 수정
테스트 ID `SRCH-01`~`SRCH-15`는 명세 50번 §7 기준으로 신설. 최소 0/1/29/30/31/60/61/100/1000/5000건, 희소·일반 검색어, 한글 조합, NFC/이모지, 매우 많은 마음, cursor 청크 중간 경계, ID 중복/오래된 응답, 다기기 및 이중 계정, 삭제 후 복귀, 320/390/430px·200% 확대. 실패 시 원인 수정 후 재실행. 비용 계측은 서버가 실제 조회한 entries/index/reflections 문서 수와 query count, network bytes, elapsed p50/p95, 함수 호출 수를 합산하되 **본문/검색어·민감 ID/해시·토큰 기록 금지**. 에뮬레이터 읽기 수를 실 요금으로 둔갑시키지 마라.

실행:
```sh
npm ci
npm run check
npm run test:auth
npm run test:firebase
npm run test:draft-sync
npm run test:e2e
npm run test:ait
npm run test:real:failclosed
npm run bundle:ait:review
npm run test:entry:e2e
npm run check:secrets
```
필요한 새 스크립트는 `package.json`에 추가, GitHub Actions 사용 가능 시 새 테스트 연결. 실제 React 화면 및 동일 테스트 fixture 캡처로 시각 회귀 점검(비교용 HTML만 제출 금지). 실서버·토스/실기기 테스트는 실제 수행하지 않았다면 NOT_RUN/BLOCKED.

### Gate 6 — 성능 결과 따른 설계 판단
희소 검색이 1000/5000건에서 과도한 읽기/지연/비용/서버 scan_limit을 유발하면 **측정 결과를 먼저 제시**하고, 정확성 훼손 없이 Phase B의 private per-user index vs projection 선택안을 비교하여 `docs/qa/`에 설계 및 migration/동시성/1:N/1MiB/쓰기 경로 보존 위험을 설명. 기존 마음은 클라이언트 SDK가 직접 쓰므로 searchProjection 임의 도입 시 정합성이 깨질 수 있다. 실제 Rules/index 추가·쓰기 경로 변경·마이그레이션은 운영 승인 전 로컬/에뮬레이터에서만. 시간이 촉박하면 안전한 구현만 완료하고 미완료를 **BLOCKED**로 명확히 보고; 실제 기능이 완성됐다고 과장 금지.

## 3. 결과물
1. 동작하는 기능 브랜치(명세 50번이 포함됨) + 변경 코드·테스트.
2. `docs/qa/archive-server-search-2026-12-06.md`: 전/후 UI 및 호출 구조, SRCH-01~15, 실제 테스트 명령과 PASS/FAIL 수치, 대표 스캔 비용/성능 측정표, 보안·데이터 정합성, 실행 안 한 항목, 배포 delta.
3. 필요한 디자인/정책 문서의 **최신 결정 우선** 업데이트. 기존 연구 이력 삭제는 금지.
4. `feat/firebase-live-readiness-20261205` 대상으로 **Draft PR** 작성. 절대 main 병합/배포 안 함. 사용자가 한 번에 검수하도록 실제 React 화면 캡처 또는 검수 빌드 접근 방법을 정리.
5. 최종 보고는 한국어로 **(a) 구현 요약 (b) PR URL와 커밋 (c) 테스트 명령·진짜 결과 (d) 조회/비용 지표 (e) 차단·위험·운영 승인 필요 사항** 순서로. 실서버 인증/배포 이전이면 반드시 미완료 표시. 별도 승인이 필요한 조작은 하지 말고 지금 가능한 안전한 과업을 최대한 마칠 것.

## 추가 지침
- 사용자에게 필요 없는 내부 용어·상태 코드는 UI에 노출하지 않는다.
- 데이터 보호·서비스 안정성·비용 안전성이 미관 최적화보다 우선.
- 기존 테스트를 없애거나 수정해 실패를 숨기지 말 것.
- 링크/PR 생성 실패 시 작업 결과와 정확한 오류를 보고하되 거짓 완료 보고 금지.
- 구현계획서만 읽고 완료라고 하지 말고, 실제 코드·E2E·에뮬레이터 결과를 증거로 남겨라.
