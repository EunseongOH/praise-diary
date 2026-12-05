# 다정록 F안 아카이브 서버 검색 고도화 — 상세 구현 명세 v1.0

- 작성: 2026-12-06 (KST)
- 상태: **[확정] 사용자 검색 경험**, **[구현안] 서버·캐시 설계**, **[검증 필요] 실제 서버 성능·운영 배포**
- 기준 HEAD: PR #33 `feat/firebase-live-readiness-20261205`, `5220dc275c198b035be36bf84e90f600cbcf69c1`
- 이 문서는 **구현 명세만** 담는다. 작성 시점에 검색 기능 자체, Firebase 배포, main 병합은 수행하지 않았다.
- 실행 지시: `docs/prompts/54_Claude_Code_Archive_Server_Search_2026-12-06.md`
- 우선순위: 최신 합의 > 이 문서 > `design-system/labs/dajeongrok/archive-f.md`의 과거 기간 필터·결과 개수 규칙 > `docs/spec/07_archive_implementation_plan.md`의 E안 연구 이력. 기존 작품·날짜·개인정보 정책을 절대 변경하지 않는다.

## 0. 작업 정의 및 성공 기준

### 문제
현재 `src/screens/ArchiveScreen.tsx`의 `startSearch()`가 `onSearch()`를 즉시 호출하고, `src/screens/App.tsx`에서 `onSearch:()=>need('all')` → `backend.loadAll()`로 모든 기록을 읽는다. 화면상 `filtered.slice(0, limit)`로 30건을 보여 주는 것은 Firestore의 30건 서버 조회가 아니다. 현재 `src/data/archive.mjs`의 클라이언트 `selectArchive`는 `title/body`만 검색하고, 기존 마음 본문 검색 명세는 구현되지 않았다. `src/data/access/firestoreRepository.ts`는 페이지형 기본 아카이브 조회를 지원하므로 이를 검색과 분리해야 한다.

### 달성 목표
1. 검색 모달 진입·빈 입력에 **전체 본문 네트워크 조회 0회**. 마음 필터만 켠 경우는 명시적 검색으로 간주하여 최초 검색을 허용한다.
2. 마지막 유효 입력/조합 완료 후 약 **400ms 자동 검색**. 입력 시 연속 호출 금지. Enter 시 즉시 실행 가능하되 IME 조합 중 중복 실행 금지.
3. 결과는 최신순 **30건 페이지**. `더 보기`는 다음 일치 결과를 서버에서 추가 요청하며, 결과 30건이 Firestore 30 reads를 의미하지 않는다는 점을 코드·측정으로 구분한다.
4. **검색 결과 전체 개수**, `N/전체`, `30개 이상` 등 계수 UI 제거. 초기화·상태 안내는 유지.
5. **전체 기간 기본**, 검색 UI의 연도/월 기간 필터 **제거**. 전체 아카이브 검색은 전체; 이미 특정 월에서 진입한 별도 월 아카이브는 해당 월만(기존 `scopeMonth` 계약 유지). 달력·월별 탐색 화면은 그대로.
6. 기존 F안 검색 모달, A 직선 언더라인, `DiaryRow`, 마음 존재 필터, 꺼내보기/도감/작품/기록 상세 복귀 유지.
7. 검색어·검색 결과·원문은 **인증 세션의 메모리만 캐시**, 화면을 완전히 닫았다가 다시 열어 유효 검색을 할 때 **첫 페이지 서버 재조회**. 상세 왕복은 같은 검색 세션으로 복귀. 기록·마음 변경 시 관련 캐시 무효화; 로그/URL/영구 저장 금지.
8. 서버 조회가 느리거나 비싸면 부분 결과를 전체 결과인 듯 표시하지 않고, 검색 인덱스 게이트를 통과할 때만 출시.

### 검색 의미 / 사양
- [확정] 기본 검색 대상: 일기 `title`, `body`; 기존 사용자가 승인한 아카이브 명세의 **덧붙인 마음 `body` 검색도 구현 대상**이다. `referencePrompt`, 날짜/메타데이터, 임시초안, 휴지통, 탈퇴한 계정의 데이터는 제외.
- [확정] `withReflection` 토글은 **마음이 하나 이상 있는 일기만**을 걸러내는 AND 조건. 검색어를 마음 본문에서 찾는 것과는 독립적; OFF는 '마음 없음만'이 아닌 '전체 포함'. 레이블은 현재 확정 UI를 유지.
- [확정] 한 일기가 제목/본문/여러 마음에 일치해도 **결과는 일기 1건**. 정렬: `entryDate DESC, createdAt DESC, id DESC`. 관련도 정렬 도입 금지. 삭제된 일기 제외, 최근 삭제 7일 정책 유지.
- [구현안] `String.normalize('NFC')`, Unicode 공백 연속 축소/trim, 영문 소문자 비교, **literal 연속 부분문자열 검색**. 정규식/초성/유사어/AI 검색 없음. 1문자 검색 허용, 최대 200 Unicode code points; 초과는 개인정보 없이 유효성 피드백. 다단어는 정규화된 연속 구절과 일치.
- [구현안] 일치 문맥은 제목/본문 우선, 마음 본문만 매치된 경우 `덧붙인 마음에서` 보조 문맥(내용을 필요 최소한으로만 반환). 어느 마음이 맞았는지는 고정된 선택 기준(예: 최신 `createdAt` 후 `id`)을 택하고 테스트; HTML 주입 없이 React text node + `<mark>` 또는 동일 디자인 토큰 안전 렌더링. 검색 하이라이트 정규화 오프셋 안전성 테스트. 긴 기록/이모지·조합문자 자르기 주의.
- 검색창만 열고 비워 놓으면 이전 F안처럼 dim; **마음 토글만 켜면** 필터-only 첫 결과 30건 조회. 검색어 삭제 시 마음 필터는 그대로 두고 해당 상태를 반영. 전체 초기화 시 필터까지 해제.

## 1. 브랜치·참조 우선순위·절대 금지

- 코드 작업은 PR #33의 최신 HEAD에서 **새 기능 브랜치** 생성. `main`에서 바로 작업하지 않으며 PR #17→#33의 적층 구조를 존중. 로컬 미커밋·충돌 변경은 보존하고 먼저 조사.
- 시작 전 `git status`, `git branch -vv`, `git log -5 --oneline`, `git remote -v`로 실제 작업 디렉터리 확인. 이 문서에서 적은 HEAD 이후 변동이 있으면 새 최신 브랜치를 비교해 반영.
- 반드시 확인할 문서: `AGENTS.md`, `CLAUDE.md`(있다면), `docs/spec/01_서비스_누적_PRD.md`, `docs/spec/07_archive_implementation_plan.md`(과거 참고), `design-system/labs/dajeongrok/archive-f.md`, `design-system/principles.md`, `design-system/component-inventory.md`, `src/content/copy.ts`, `docs/backend/live-approval-request-2026-12-05.md`, `docs/qa/firebase-live-readiness-2026-12-05.md`.
- 실제 사용자 본문·마음·인증 토큰·토스 mTLS 비밀값을 콘솔/analytics/Network GET query/log/Sentry/에러본문에 출력하지 말 것. 오직 가상 테스트 데이터 사용. 권한 없는 전역 조회 금지.
- 실제 `dajeongrok-a5f49`에 DB 쓰기·API 활성화·요금제 변경·Rules/index 배포·Functions 배포·IAM/Secret 변경·App-in-Toss 업로드 **금지**. `main` 병합·force push·로컬 미커밋 정리 명령 금지.
- 인증 실패 시 데모/타 계정 데이터로 fallback 금지. 기록·마음 삭제/복원/탈퇴/작품 마감·날짜 경계·초안 12h 정책 수정 금지. 기존 제공자별 분리 계층 유지.

## 2. 코드 변경 대상 / 의존 관계

| 파일 | 최소 변경 |
|---|---|
| `src/screens/ArchiveScreen.tsx` | UI 검색 상태 머신, 기간 필터 제거, 개수 제거, 서버 검색 결과 독립 전달, 스냅샷 복원, 검색 필터-only·에러 |
| `src/components/ArchiveControls.tsx` | 기존 plain SearchField의 `onCommit`와 composition 이벤트 분리; 400ms debounce는 화면/훅 계층에서 구현(공용 컴포넌트 다른 소비자 회귀 금지) |
| `src/screens/App.tsx` | `onSearch:()=>need('all')` 교체; 기본 archive 페이지와 검색 페이지를 서로 다른 상태로 유지, UI→서비스 요청/취소 연결 |
| `src/data/backend.ts` | `searchArchive(request)` / `SearchResponse` 타입, `nextCursor` 및 안전한 매치 메타 |
| `src/data/connectBackend.ts` | 로그인된 사용자 전용 gateway 연결, 사용자 교체/epoch 확인, fail closed |
| `src/data/access/draftGateway.ts` 또는 전용 `archiveSearchGateway.ts` | 기존 토큰 기반 POST API 패턴 재사용, timeout/재시도/검증, query in body (URL 금지) |
| `backend/drafts/draft-api.mjs`, `backend/functions/index.mjs` | 기존 `diaryApi` 인증/라우팅 재사용, GET이 아닌 POST 검색, 입력 상한·속도 제한·계정 상태 검증 |
| `src/data/archive.mjs` | client/demo 검색 정규화 동등성, 순수 match 함수 테스트. 서버와 같은 결과 계약 유지 |
| `src/components/DiaryRow.tsx` | 필요 시 검색 근거(마음 본문 문맥) 전용 optional prop만 추가 |
| `backend/firebase/firestore.indexes.json`, `firestore.rules` | 1차 스캔 설계에 필요한 최소 index만 검증; 신규 Rules/index 배포는 이번 PR 금지 |
| `tests/firebase/*`, `tests/e2e/*`, `tests/archive.mjs` | 성능/보안/정확성/상태/복귀 회귀 검사 |
| `docs/qa/*` | 쿼리별 문서 조회 수·바이트·p95·작동/차단 상태 기록. 민감 텍스트 원본 금지 |

디자인 토큰과 전역 CSS 변경은 불가피한 경우에만. 검색 화면에 새 chip, 대시보드, 기간 아이콘, 수치 배지, 자체 임의 팝업을 추가하지 않는다.

## 3. API 계약 및 인증

### 요청 제안
```ts
type ArchiveSearchRequest = {
  query: string;                  // '' allowed only with withReflection true
  withReflection: boolean;
  scopeMonth?: `${number}-${number}`; // from trusted UI route; server validates
  cursor?: string | null;
  limit: 30;
};
type ArchiveMatch = { field: 'title' | 'body' | 'reflection'; snippet?: string; reflectionId?: string };
type ArchiveSearchItem = { entry: EntryRecord; reflectionCount: number; match: ArchiveMatch | null };
type ArchiveSearchResponse = { items: ArchiveSearchItem[]; nextCursor: string | null };
```
실제 타입은 기존 타입 재사용. `POST /archive/search`를 `diaryApi` 내 endpoint로 추가한다(별도 유료 서비스·함수·비밀값·DB·외부 검색 SaaS 추가 금지).

- `Authorization: Bearer <Firebase ID token>`은 기존 인증 gateway 방식; 토스 인증 완료·account active·세대별 UID/ownerEpoch/contentEpoch 정책을 우회하지 않는다. 클라이언트가 제공한 UID는 절대 권한 근거로 사용하지 않는다.
- 검색어는 JSON body에만 싣는다. 로그·트레이스·검수 스크린샷에도 쓰지 않는다. 오류 코드는 클라이언트용 고정 문자열로 매핑하고 Firestore 내부 경로/원문/토큰 비노출.
- 입력 `query`: normalize 후 200 code points 초과 거절; 빈 입력+OFF=서버 요청을 보내지 않는 것이 원칙, 요청 시 400; limit은 정확히 30 또는 서버에서 상한 30으로 clamp; cursor 길이·구조·타입·scope/user/epochs/필터/검색어 fingerprint/만료 검증. 인가되지 않은 scope, 원본 query 텍스트를 담은 cursor 또는 클라이언트가 임의 조작하는 정렬값 금지.
- Rate limit은 기존 `diaryApi` 정책 고려. 분산 인스턴스에서 in-memory rate limit이 전역 hard cap이 아니라는 점 명시. 보안 및 과금 위험을 방지할 서버측 `MAX_SCANNED_DOCS_PER_CALL`, deadline, maximum response bytes, per-user throttling 검증을 구현. 제한 초과를 `없음`/성공으로 위장하지 말고 명시적 `search_limit` 오류 및 UI 재시도/안내(대량 데이터 실측 시 인덱스 게이트).
- `Cache-Control: no-store`, 인증·CORS·origin 검사 일치, 전용 인증 오류 시 fail closed. 검색 request body를 서버 telemetry에 직렬화하지 않는다.

## 4. 서버 검색 1차 구현: 스트리밍 스캔 / 정확성 우선

Firestore Standard 일반 쿼리는 임의 한글 substring 풀텍스트 검색을 기본 제공하지 않는다. **보이는 검색결과의 30개 페이징과 서버 조회 문서 수 30개를 혼동하지 말 것.** 1차 검색은 인증된 서버에서만 아래 방식을 수행한다.

1. 사용자 `users/{uid}/entries` 경로에서 `entryDate desc, createdAt desc, __name__ desc`로 정렬해 `CHUNK=30~50`건씩 Firestore 커서 조회. 월 검색 시 `entryDate` 범위를 명시하되 `orderBy`·색인 합치기 시험(필요 composite index는 에뮬레이터에서 테스트). OFFSET 금지.
2. 청크의 각 일기마다 제목·본문 정규화 포함 여부 검사. `withReflection` 및/또는 검색어의 **마음 본문 검색** 요구 시, 관련 `reflections`를 `entryId in [청크 IDs]` 단위(최대 30 IDs/query)로 일괄 조회하여 매핑. **일기마다 마음 N+1 쿼리 금지**. 검색에 필요한 마음만 서버 메모리에서 사용, 응답에는 총 개수와 최신 매치의 짧은 문맥만 반환. 마음의 `entryId` 인덱스 유효성 확인.
3. 정렬 순서대로 판정. 검색어가 title/body 또는 연결된 마음 body에 일치하고, 마음 필터 조건을 만족한 일기만 `items`에 추가. 중복 ID 금지.
4. 30건을 채운 시점에는 **마지막으로 검사한 raw 일기**의 `entryDate/createdAt/id`를 커서로 사용. 마지막으로 매치된 일기가 아닌 raw 검사 위치라는 점을 명시. Firestore에서 미처리한 청크 잔여 데이터는 다음 요청 때 커서 뒤부터 다시 조회하면 안 되므로, 30건 채운 위치에서 즉시 중단하거나 다음 커서를 '마지막 처리한 entry'로 설정. 응답의 순서·누락 회귀 필수.
5. 30건 미만이면 raw 컬렉션 끝까지 청크 조회. 실제 소진 확인 후 `nextCursor=null`. 끝을 확인하지 못하면 0건이더라도 `없음`으로 표현하지 않는다. 다음 raw 문서 존재 여부를 안전하게 검사하거나, 필요한 경우 1회 확인 조회를 사용.
6. 클라이언트가 사용하는 `cursor`는 사용자/검색어 fingerprint/필터/월/epochs/처리 마지막 tuple/TTL에 결속. 타 사용자·옛 검색어로 재사용하거나 변조 시 고정 오류. 인증은 매 요청 독립 확인.
7. **동시 수정/삭제/복원**: Firestore의 여러 요청에 걸친 고정 snapshot이 기본 보장되는 것은 아님. 안정된 정렬 키(수정 시 `createdAt`·`entryDate` 불변)를 유지하고, 중복 ID 제거; 목록 진입·검색 재실행/자체 변경 시 최신성 확인. 실시간 다기기 편집 중 페이지를 넘길 때 완벽한 point-in-time 결과를 보장한다고 주장하지 말고 문서화. 바뀐 데이터 때문에 오래된 anchor가 없어도 복귀 fallback.
8. 스캔 비용이 상한에 걸리면 **명시적 실패**, 숨겨진 partial `items`를 마치 완전한 검색처럼 보여주지 말 것. 아래 §7 게이트를 충족하지 못하면 Phase B 전환.

### 왜 당장 새 인덱스를 쓰지 않는가
현 상태의 `reflections`는 클라이언트가 직접 `saveReflection` / `deleteReflection`하며 색인 `reflectionCount`를 트랜잭션으로 갱신한다. 1차 단계에서 별도의 `searchProjection`을 추가하면 모든 마음 쓰기 경로를 서버 쪽으로 이전하거나 동기화 트리거를 설계해야 **거짓 누락 없는 검색**이 된다. 월간 작품·휴지통·탈퇴까지 고려한 쓰기 정합성 비용이 크므로, 무턱대고 projection을 만들지 않는다.

## 5. Phase B — 측정 미달 시 인덱스 설계(자동 배포 금지)

아래 조건 중 하나가 발생하면 정확한 결과를 포기하지 말고, **측정 근거와 함께 Phase B 설계/테스트까지 구현**하되 서버 배포·유료 외부 서비스 설치는 금지:
- 1,000/5,000개 fixture 희소 검색에서 임의 scan cap을 자주 초과.
- 모바일 WebView/에뮬레이터/실서버 허용된 측정에서 사용성 허용범위를 넘는 지연.
- 같은 소수 검색으로 지나치게 많은 Firestore documents/bytes를 반복 읽는 비용 위험.
- 마음 본문 매칭을 위해 과도한 reflection fanout/read 발생.

Phase B 비교 기준:
A) **부분문자열 전용 private 검색 인덱스**: 사용자별 token/ngram 후보 문서, 마지막엔 원문으로 **반드시** 검증. 한글 1자·2자/3자, 띄어쓰기·NFC·영문, 장문, 인덱스 크기 폭증, Firestore 문서/쿼리 상한, 후보집합 pagination의 정확성까지 확인. 일반 ngram만으로 후보를 연속부분문자열로 오판하지 않는다.
B) **개인별 검색 projection**: 일기 및 마음을 읽기 모델로 결합. Firestore 1MiB 문서 제한, 무제한 1:N 마음, 반복 쓰기·정합성·기기 직접 쓰기 경쟁을 확인. 모든 mutation path에서 atomic 유지가 불가능하면 사용 금지.
C) 데이터가 커지고 요구 성능을 도저히 만족하지 못하면 다른 인프라는 **새로운 제품/비용 승인 필요**로 분리. 사용자 요청 없이 Algolia/Typesense/Elastic·Enterprise 전환하지 않는다.
Phase B의 도입 여부는 **측정 결과가 결정**하며, P0 요구사항을 영구적으로 제한하거나 조용히 부분 검색으로 대체해서는 안 된다.

## 6. UI 상태 머신·캐시·상세 복귀

### 상태
`closed`, `open-idle`(입력 없음/필터 OFF, dim), `debouncing`, `loading-first`, `results`, `empty-confirmed`, `loading-more`, `error-first`, `error-more`, `search-limit-exceeded`. 검색어 입력 상태(`draftQuery`)와 실제 실행 검색어(`committedQuery`) 분리. 결과 없는 화면은 모든 raw 데이터를 서버가 검색한 뒤에만. 동시성은 `requestId`/generation + AbortController, 서버에 이미 제출된 요청이 브라우저에서 취소돼도 요금이 들 수 있음을 유의. 동일 키 in-flight dedup.

### 화면
- 검색 헤더의 `PeriodPicker` 제거, 이미 지정된 월 범위의 검색은 내부 scopeMonth만 유지. 남는 영역에 새 빈 컨트롤/장식 삽입 금지. 마음 필터는 가로 위치·44px 히트 영역·언더라인 상태 준수.
- `칭찬 {filtered.length}개`, `{Math.min(count,total)} / {total}개` **삭제**. `더 보기`만 제공; 버튼 표시 기준은 `nextCursor!==null` (보이는 배열 길이 vs total 비교 금지). 기본 목록의 필요하지 않은 개수 표시도 이 화면에서 제거.
- 검색 입력 400ms 중단 전에는 이전 검색 결과를 새 검색어의 결과인 것처럼 표시하지 않음; 이전 요청 늦게 돌아와도 버림. Enter 즉시 검색하되 조합 중에는 막음. 단순 `SearchField.onCommit`에서 연쇄 요청 발생시키지 않음.
- 새 검색어/필터 변경 시 결과 페이지·cursor·scroll만 초기화; 입력 focus 유지. 더 보기 중 실패 시 이전 30건 그대로, 버튼 위치에서 재시도. 오류/빈 결과는 유효 query와 필터 표시. 접근성 상태 안내는 전체 개수를 노출하지 않고 `검색 중이에요` / `찾는 칭찬이 없어요` / `검색할 수 없어요`.
- 메모리 검색 결과는 **검색 세션/사용자에 종속**. 화면 닫기→재진입 후 같은 검색어를 실행하면 **첫 페이지를 서버에서 새로 확인**; 단순 reopening만으로 검색어가 비어 있으면 전 본문 요청하지 않음. 상세→목록 왕복은 searchOpen·query·withReflection·loadedPages·스크롤·anchor/focus 유지, 모바일 키보드 강제 재오픈 금지.
- 본인이 원문/마음을 저장·수정·삭제·복원·전체삭제하면 `changeEpoch`를 올리고 연결 검색 캐시 무효화/재검색. 다른 기기 변경은 검색 재진입 첫 서버 조회로 반영. 로그아웃·탈퇴·다른 UID에서 즉각 메모리/DOM/작품 캐시 삭제.
- 기존 전체 기록 목록은 `loadArchivePage` 기반 유지. 검색 결과를 `state.entries`와 섞어 기본 목록 cursor/complete를 오염시키지 않는다. 기록 1건 이상인데 아직 첫 페이지를 읽지 않았다면 돋보기를 잘못 숨기지 말 것(`entryTotal` 활용).

### 캐시
- 초기 버전: `Map<scopeKey, { queryKey, filter, loadedPages, nextCursor, epoch, ownerToken }>` 등 메모리 구성, LRU 최대 5검색 또는 150 item(추천 기본값; 실제 예산 계측 후 조정), 실 데이터 저장소/IndexedDB/sessionStorage/localStorage 금지. 별도 전체 콘텐츠 캐시에서 유입되는 원문으로 검색하지 않음.
- **서버 재조회가 '최신성 확인'**: 재진입 시 별도 `searchRevision` 문서 조회를 추가하지 않는다. TTL만으로 신선함을 주장하지 않는다. Phase B에서 revision 메타 도입 시 일기·마음의 모든 쓰기에서 증가하는 원자적 버전 계약이 선행 조건.
- 인증/epoch 이동 시 cache key만 바꾸는 것이 아니라 **캐시 실물 폐기**. 응답 도착 후 owner/epoch 비교 및 폐기.

## 7. 자동검수·비용/성능 게이트

### 단위/통합 자동 테스트
`SRCH-01` 오픈만 해서는 검색/전체 본문 조회 0회. `SRCH-02` IME composition/400ms/연속 타이핑/Enter·clear. `SRCH-03` 빈 입력+필터 ON, 토글 해제 시 dim. `SRCH-04` 전체·월 진입 범위 차이와 UI 기간 필터 제거. `SRCH-05` 0/1/29/30/31/60/61건 결과, 마지막 버튼 소멸. `SRCH-06` 검사가 30번째 일치에서 청크 중간에 끝난 경우 cursor 정확성. `SRCH-07` 제목/본문/마음 본문 중복 매치·최신 마음 문맥·마음 조건 AND. `SRCH-08` NFC·한글 조합·이모지·특수문자·공백·최대 200 code points. `SRCH-09` 요청 out of order/탭 전환/닫기/계정 전환/중단/재시도. `SRCH-10` 상세/수정/마음 작성·삭제/복원/원본 삭제 후 스크롤·anchor. `SRCH-11` 사용자 A/B 간 읽기·cursor·비인증/탈퇴 후 token 거부. `SRCH-12` 최대 scan·부하·rate 제한·용량 제한 처리, 0건 성공으로 위장 방지. `SRCH-13` URL/로그/스토리지/analytics/오류 응답에 민감 검색어 없음. `SRCH-14` 예전 데모 `sessionStorage` 시연은 여전히 동작(서버 미연결 상태 차이는 명시). `SRCH-15` 저장·마감·달력·도감·휴지통·꺼내보기 회귀.

### 성능 fixtures / 계측
- 각 계정 0, 1, 30, 31, 100, 1,000, 5,000개 일기; 데이터 분포: 0%, 0.1%, 1%, 10%, 80% match; 마음 0/1/5/많음, 5년 이상 범위, 본문 최대 12k와 한글·NFC.
- 각 시나리오에서 첫 검색/재검색/더 보기/재진입: `serverDocumentReads`(entries/index/reflections 분리), `queryCount`, `responseBytes`, `durationP50/P95`, `functionCalls`, `requestsCancelled`, `errorRate`, `cacheHits`. 로그에는 ID/UID/hash/query/본문을 남기지 말고 **집계 숫자만**.
- 1,000/5,000개 희소 검색에서 최악 스캔과 시간 초과·쿼터 초과를 명시. 서버 총 reads 상한·rate-limit이 운영상 유효한지 계측하고, 기본 성능이 부적절하면 Phase B gate 블록. 임의 숫자를 실제 측정값으로 제시하지 않는다.
- Firestore read 과금은 문서 조회뿐 아니라 쿼리 종류에 따른 index-entry read도 고려. 에뮬레이터의 로컬 읽기 수와 실서버 청구액 동치로 주장 금지. 실제 서울 요금·함수/egress/스토리지 비용 및 Query Explain은 승인된 범위의 읽기 검수에서 따로 계산.
- 참고 공식 문서: https://firebase.google.com/docs/firestore/solutions/search , https://firebase.google.com/docs/firestore/query-data/query-cursors , https://firebase.google.com/docs/firestore/pricing , https://firebase.google.com/docs/firestore/query-explain .

### 테스트 명령/산출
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
실제 빌드+동일 fixture Playwright 스크린샷을 320/390/430px·200% 확대·짧은 viewport·IME·키보드/탭/VoiceOver 대체 검사로 수행. 렌더 UI에서 기간 필터/총개수/30개 이상 표시 유무 검사. 에뮬레이터/CI PASS는 토스 실기기·실서버 검증을 대신하지 않는다.

## 8. 개발 순서 / PR 종료 조건

- **Gate 0 — 진단**: 작업 트리/PR 관계/변경 금지 파일 확인, 기존 테스트 baseline, 구현 매트릭스 작성.
- **Gate 1 — 정규화·계약**: API 타입/오류/정렬/커서·security 테스트를 먼저 만든다.
- **Gate 2 — 서버**: 인증/owner/epochs + bounded batch scan + reflection batch + cursor/limit 처리 + 테스트. 실제 서버 변경 X.
- **Gate 3 — 프런트**: UI 기간/개수 제거 + debounce + 결과/기본 상태 분리 + 페이지/에러 처리 + 검색 문맥.
- **Gate 4 — 캐시/복귀**: 재진입 서버 확인 + stale 응답 거부 + 직접 mutation invalidation + 스크롤/초점.
- **Gate 5 — 비용·품질**: QA fixtures 5k, 성능/읽기 예산 보고, 프라이버시/Routing/A11y/회귀. 불합격이면 Phase B 분석 및 필요 최소 코드만.
- **Gate 6 — 결과 제출**: 코드 PR은 **PR #33 기반 Draft PR**로 생성(자동 병합/배포 금지); 관련 파일·검사 명령/실제 PASS 수치·NOT_RUN/BLOCKED·Firestore deployment delta·비용 측정·남은 위험 문서화. 기존 결과를 새 버전 PASS로 재사용 금지. 사용자 검수는 화면과 출처가 분명한 단일 실제 React 리뷰 빌드로 최대한 한 번에.

## 9. 수용 조건(DoD)

- [ ] 검색 UI에 기간 필터/결과 수치 없음, F안 A언더라인 유지
- [ ] 조건 비활성 검색 진입 시 본문 전체 다운로드 0회
- [ ] 400ms IME-aware debounce·Enter·경합 처리
- [ ] 첫 결과 30건·더 보기 cursor, 0/30/31/5k 정확성
- [ ] 제목/본문/마음 본문 검색, 마음 존재 필터 AND, 결과 하나당 일기 하나
- [ ] 최소 2명 사용자 격리, 탈퇴 토큰/오래된 epoch/URL·로그 누출 방지
- [ ] 빈 결과/오류/스캔 예산 초과 구분, 거짓 성공 금지
- [ ] 재진입 첫 서버 조회, 본인 mutation 즉시 무효화, 계정 변경 완전 제거
- [ ] 기본 아카이브·캘린더·도감·저장·휴지통·작품/마감·꺼내보기 회귀 PASS
- [ ] 실측 비용/성능과 확장 게이트 판단, 출시 가능/불가 구분
- [ ] 비공개 테스트/운영 데이터 변경 없음, main 미병합, 사용자 검수용 Draft PR만
