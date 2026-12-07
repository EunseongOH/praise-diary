# 아카이브 서버 검색 (2026-12-06)

- 브랜치: `feat/archive-server-search-20261206`. 명세 브랜치 `docs/archive-server-search-plan-20261206`(`cda8df5`) 위에서 만들었고, 명세 브랜치는 PR #33 헤드 `5220dc2` 위에 있다.
- 명세: `docs/spec/50_Archive_Server_Search_Implementation_Plan_2026-12-06.md`, 실행 지시: `docs/prompts/54_…`
- **실제 Firebase(`dajeongrok-a5f49`)에는 아무것도 하지 않았다.** 읽기, 쓰기, 배포 모두 없다. 모든 서버 검수는 로컬 에뮬레이터(`demo-dajeongrok-local`)와 가상 데이터로만 했다.

상태 표기: `PASS` 실행해서 확인함, `FAIL` 실패, `BLOCKED` 승인이나 외부 조건 필요, `NOT_RUN` 실행하지 않음.

## 0. 요약

| 항목 | 상태 |
|---|---|
| 검색창을 열기만 하면 서버 요청 0회, 기기 읽기 0회 | PASS (에뮬레이터 E2E) |
| 400ms 자동 검색, 한글 조합 중 검색 안 함, Enter 즉시 | PASS (E2E, 가짜 시계) |
| 제목·본문·덧붙인 마음 검색, 마음 필터 AND, 일기 하나당 결과 하나 | PASS (서버 + 데모 동일 규칙) |
| 30개씩 커서로 더 보기, 결과 개수 표시 없음, 기간 필터 없음 | PASS |
| 서버가 다 확인하기 전에는 "없음"을 표시하지 않음 | PASS (호출 예산, 시간, 응답 크기 제한 뒤 이어서 조회) |
| 재진입 시 서버 재조회, 내 변경 후 재검색, 상세 왕복 복원 | PASS (에뮬레이터 E2E) |
| 2개 계정 분리, 다른 계정·다른 검색어의 커서 거부, 탈퇴·세대 토큰 거부 | PASS |
| 검색어가 URL·로그·통계·기기 저장소에 남지 않음 | PASS |
| 5,000개 계정에서 드문 검색어 | **게이트 미달(측정값은 §8)**. 결과는 정확하지만 에뮬레이터에서 첫 페이지까지 수 초. Phase B 설계는 §9, 구현·배포는 승인 전 금지 |
| 2차: 마음 무제한 읽기, 동시 요청 예산 초과, 검색 keepalive, 커서 만료 위조 | 수정 전 FAIL 재현 → 수정 → PASS (§13.1). 호출당 3,000읽기 절대 상한, 예산 선예약 |
| 2차: 월 목록 검색, 검색 중 계정 전환, 삭제 후 복귀, 글자 200%·키보드·화면낭독기 알림 | PASS (에뮬레이터·Chromium, §13.3). 320px 미만 페이지 확대는 앱 전체 최소 폭 정책이라 제품 결정 필요. 실기기 VoiceOver·TalkBack NOT_RUN |
| 2차: `diaryApi` 재배포 영향·롤백 절차 | 문서화 (§13.4~13.7). 배포는 하지 않음 |
| 실서버 배포(`diaryApi` 재배포), 실기기 QR 검수 | **BLOCKED**: 승인 필요. 이번 작업에서 하지 않음 |

## 1. 전과 후

| | 전 (PR #33) | 후 |
|---|---|---|
| 검색 열기 | `onSearch → need('all') → loadAll()`: 모든 일기 본문을 기기에서 읽음 | 아무것도 읽지 않음. 흐린 기본 목록만 보임 |
| 검색 실행 | 기기 메모리의 `selectArchive`(제목·본문만) | `POST /archive/search`(diaryApi). 서버가 제목·본문·덧붙인 마음을 확인 |
| 결과 30개 | 이미 읽은 전체 목록을 `slice(0, limit)` | 서버 커서 페이지. 30개는 문서 30개 읽기를 뜻하지 않음(§8) |
| 결과 표시 | `칭찬 N개`, `N / 전체개`, 기간 선택 | 개수 없음, 기간 선택 없음. `더 보기`는 `nextCursor`가 있을 때만 |
| 데모(sessionStorage) | 같은 화면 | 같은 화면. 서버와 같은 매칭 모듈로 메모리에서 검색(`searchEntries`) |

## 2. 파일별 변경 (Gate 0 매트릭스)

| 파일 | 변경 |
|---|---|
| `backend/drafts/archive-search.mjs` (신규) | 정규화(NFC, 공백, 소문자), 매칭 순서(제목 → 본문 → 최신 마음), 이모지를 자르지 않는 문맥, 정렬. 서버와 데모가 함께 씀 |
| `backend/drafts/draft-api.mjs` | `POST /archive/search`: 입력 검증, 계정·세대·epoch 확인, 단계적 청크 스캔, 마음 `in` 일괄 조회, 커서, 호출 예산, 사용자별 분당 읽기 예산, `onSearchStats`(숫자만). `makeRateLimit`에 가중치 인자 |
| `src/data/access/contract.ts` | `ArchiveSearchRequest/Item/Page/Match`, 게이트웨이 `searchArchive`, 오류 `search_limit`·`search_expired` |
| `src/data/access/draftGateway.ts` | `POST /archive/search` (기존 토큰·Origin·no-store·`application/vnd.dajeongrok+json` 그대로) |
| `src/data/connectBackend.ts`, `backend.ts` | `searchArchive`: 페이지가 차거나 마지막 일기까지 확인할 때까지 커서로 다시 요청. 응답 일기는 `fromFirestoreDocument`로 소유자 확인. 새 검색이 시작되면 더 묻지 않음 |
| `src/data/archive.mjs`, `archive.d.mts` | 서버 매칭 모듈 재사용, 데모용 `searchEntries`, 정렬 동점은 id 내림차순(Firestore와 같음), 미리보기 위치 안전장치 |
| `src/screens/ArchiveScreen.tsx` | 검색 상태(입력/실행 분리, 400ms, 요청 토큰, 같은 요청 합치기, 더 보기 실패 보존, 만료 커서 재시작), 기간 선택·개수 제거, 메모리 캐시(`SearchCache`) |
| `src/screens/App.tsx` | `need('all')` 제거, 서버/데모 검색 연결, 결과에서 연 일기를 상태에 추가, 모든 변경에서 캐시 비움 |
| `src/components/ArchiveControls.tsx` | `SearchField.onEnter` (조합 중 Enter 무시는 그대로) |
| `src/components/DiaryRow.tsx`, `components.css` | `reflectionMatch` 한 줄(`덧붙인 마음에서 · …`), 하이라이트 위치 안전장치, 초기화 오른쪽 정렬 |
| `src/content/copy.ts` | `COPY.search`(검색 중이에요 / 찾는 칭찬이 없어요 / 검색할 수 없어요 / 200자 안내). 쓰지 않게 된 `loading.search` 제거 |
| 테스트 | `tests/firebase/archive-search.spec.ts`(신규), `tests/e2e/archive-e.spec.ts`(개정), `tests/draft-sync/draft-sync.spec.ts`(FETCH 개정, SRCH 신규), `tests/archive.mjs`(추가), `tests/e2e/archive-search-shots.spec.ts`(검수 캡처, 기본 실행 제외) |
| 설정 | `test:search:perf` 스크립트, `@perf`·`@shots`는 기본 실행에서 제외 |
| 문서 | 이 문서, `design-system/labs/dajeongrok/archive-f.md` v0.16, `AGENTS.md` 한 줄 |

바꾸지 않은 것: Firestore Rules, 색인 파일, `functions/index.mjs`, 초안·휴지통·탈퇴·작품 마감·날짜 경계 로직, 기본 목록의 `loadArchivePage`, 기존 `loadAll`(다른 곳에서 쓰지 않지만 계약대로 남김).

## 3. API 계약

```
POST /archive/search      Authorization: Bearer <Firebase ID token>   Content-Type: application/vnd.dajeongrok+json
{ query, withReflection, scopeMonth?, cursor: string|null, limit: 1..30, ownerEpoch, contentEpoch }
→ 200 { items: [{ entry, reflectionCount, match }], nextCursor: string|null, serverNow }
   match: null(필터만) | {field:'title'} | {field:'body'} | {field:'reflection', snippet}
```
- 소유자는 토큰의 uid뿐이다. 요청에 uid가 없고, 알 수 없는 필드는 거부한다.
- 검색어는 본문에만 싣는다. 정규화 후 200자(code point)를 넘으면 422. 빈 검색어는 마음 필터와 함께일 때만 허용한다.
- 오류: 401 토큰, 403 Origin, 410 `epoch_changed`(모두 삭제·탈퇴), 410 `withdrawn`(다음 세대가 아직 재가입하지 않음), 410 `search_expired`(커서 불일치·변조·30분 경과), 422 `invalid`, 429 `rate_limited`(기존 분당 120회), 429 `search_limit`(검색 읽기 예산, `retryAfterMs`).
- 커서 = 마지막으로 **확인한** 일기의 (entryDate, createdAt, id), 검색 조건 해시(uid·검색어·필터·월·epoch), 만료 시각(발급 +30분, 그 이상은 거절), 필요할 때만 다음 청크 크기 `s`(1~240). 검색어 원문은 들어가지 않는다. 서명하지 않았다. 평가는 §13.2.
- `Cache-Control: no-store`, 응답 오류 문구는 고정 코드뿐이다.

## 4. 서버 스캔과 한계값

1. `users/{uid}/entries`를 `entryDate desc, createdAt desc, __name__ desc` 순서로 읽는다. 기존 복합 색인 `(entryDate desc, createdAt desc)`를 그대로 쓴다(새 색인 없음). 월 검색은 같은 색인에서 `entryDate` 범위만 추가한다.
2. 청크 크기는 30에서 시작해 60, 120, 240(최대)으로 늘어난다. 흔한 검색어는 첫 30개로 끝나고, 드문 검색어는 왕복 횟수가 줄어든다.
3. 청크마다 그 일기들의 마음을 `entryId in [30개]` 쿼리로 가져온다(N+1 없음). 쿼리당 50개(`SEARCH_NOTE_PAGE`)씩이다. 30개 묶음들의 첫 쪽은 병렬로, 50개가 넘는 묶음의 다음 쪽은 앞 묶음부터 차례로 읽는다. 마음 본문은 쌓아 두지 않고, 일기마다 개수와 '검색어가 든 가장 최근 마음' 하나만 남긴다. 필터만 켠 경우도 같다. 처음에는 `entryIndex`를 읽었지만 측정상 읽기가 두 배라 바꿨다(§8 v1). `entryIndex.reflectionCount`는 Rules상 마음 없이도 ±1씩 바꿀 수 있어 상한으로 믿을 수 없다.
4. 한 호출은 페이지가 차거나, 읽기가 `SEARCH_MAX_READS`(2,000)를 넘거나, 8초(`SEARCH_DEADLINE_MS`), 응답 2MiB(`SEARCH_MAX_BYTES`)에 이르면 새 청크를 시작하지 않는다. 마음까지 포함해 **호출당 3,000읽기(`SEARCH_CALL_READS`)를 절대 넘지 않는다**(대기 중인 쪽까지 미리 셈). 마음을 다 읽지 못한 첫 일기부터 다음 호출이 이어 간다. 한 일기도 끝내지 못한 호출은 다음 호출을 일기 1개 청크로 시작시킨다(`s=1`). 일기 하나의 마음만으로 상한을 넘으면(앱으로는 만들 수 없음) `search_limit`으로 거절한다. 앱은 페이지가 차거나 `nextCursor === null`이 될 때까지 다시 묻는다. 그 전에는 "없음"을 표시하지 않는다.
5. 30번째 결과를 찾은 뒤에도 이미 읽은 청크의 나머지를 확인한다. 31번째가 있으면 커서를 그 직전에 둔다. 없고 컬렉션이 끝났으면 `null`이다. 청크가 꽉 차 있었으면 "더 있을 수 있음"이라 커서를 주고, 다음 호출이 결과 없이 끝날 수 있다(30, 60개 경계. 테스트로 고정함).
6. 사용자별 검색 읽기 예산은 분당 20,000문서, 인스턴스마다 따로 센다(최대 10개 → 전체 상한은 분당 200,000). 호출을 시작할 때 호출 상한 3,000을 **먼저 예약**하고, 끝나면 읽지 않은 만큼을 **예약한 그 1분 구간에만** 돌려준다(PR #36 `makeSearchReadBudget`). 그래서 동시에 보낸 검색도 예산을 넘지 못한다. 인스턴스 하나는 검색을 동시에 4개까지만 돌린다(256MiB, 요청 동시 처리 기본 80). 넘으면 `search_limit`으로 거절하고 화면은 "검색할 수 없어요. 잠시 후 다시 검색해 주세요."를 보인다. 결과가 없다고 하지 않는다. 두 한도가 세는 것과 세지 않는 것은 `docs/qa/search-budget-and-rediscover-review-2026-12-06.md` §2.3에 정리했다.
7. 휴지통(`trash/`), 초안, `referencePrompt`, 다른 사용자는 읽지 않는다. 휴지통에 있는 일기의 마음은 `reflections/`에 남지만, 살아 있는 일기 ID로만 조회하므로 나오지 않는다(테스트로 확인함).

**동시 수정**: Firestore는 요청 사이의 고정 스냅샷을 보장하지 않는다. 정렬 키(`entryDate`, `createdAt`, id)는 수정해도 바뀌지 않으므로, 페이지 사이에 수정된 일기는 새 내용으로 한 번만 나온다. 페이지 사이에 새로 쓴 일기가 이미 지나간 위치에 들어가면 그 검색에는 나오지 않고, 다시 검색하면 나온다. 앱은 결과를 일기 ID로 합쳐 중복을 막는다. 완벽한 시점 고정 결과라고 주장하지 않는다.

## 5. 캐시·최신성·상태

- 캐시: `App`의 메모리(`SearchCache`)에만 둔다. 최근 검색 5개까지. sessionStorage·localStorage·IndexedDB·URL에는 넣지 않는다.
- 검색을 열 때마다 비운다. 그래서 재진입하면 같은 검색어도 서버에 다시 묻는다(별도 revision 문서 없음). 검색을 닫을 때도 비운다. 상세에서 돌아올 때만 다시 쓴다.
- 이 기기에서 일기 저장·수정·삭제·복원, 마음 저장·삭제, 모두 삭제, 탈퇴가 일어나면 `forgetSearches`로 비운다. 데모는 `persist`에서 비운다. 응답이 도착했을 때 캐시 세대가 바뀌었으면 캐시에 넣지 않는다.
- 다른 계정으로 바뀌면 기존 구조대로 화면을 내리고 새로 고침한다(메모리 전부 삭제). 게이트웨이는 응답이 온 뒤에도 사용자를 다시 확인한다.
- 화면 상태: 흐림(조건 없음) / 검색 중이에요(입력이 아직 실행되지 않았거나 첫 페이지 대기) / 결과 / 찾는 칭찬이 없어요(서버가 끝까지 확인한 뒤) / 검색할 수 없어요(오류·예산) / 더 보기 중 / 더 보기 실패(이전 결과 유지, 그 자리에서 다시 검색하기) / 200자 초과 안내.
- 요청 토큰(검색 조건 + 커서)이 바뀌면 늦게 온 응답은 버린다. 같은 토큰의 요청은 하나로 합친다. 브라우저가 버린 요청도 서버에는 이미 도착해 비용이 들 수 있다. 그래서 fetch를 취소하지 않고, 대신 `connectBackend`가 그 검색의 다음 이어 묻기를 하지 않는다. `AbortController`는 쓰지 않았다(`AbortSignal.any` 지원이 오래된 WebView에서 불확실).

## 6. SRCH-01 ~ 15

| ID | 내용 | 테스트 | 상태 |
|---|---|---|---|
| SRCH-01 | 열기만 하면 조회 0회 | draft-sync `FETCH-…`(기기 읽기 0, `/archive/search` 0회), `SRCH-01/03/…` | PASS |
| SRCH-02 | 400ms, IME 조합, Enter, 이전 결과 숨김 | e2e `SRCH-02`(가짜 시계 399/400ms, compositionstart/end) | PASS |
| SRCH-03 | 빈 입력 + 필터, 필터 끄면 흐림 | e2e `F archive…`, draft-sync `SRCH-01/03/…` | PASS |
| SRCH-04 | 전체/월 범위, 기간 필터 없음 | firebase `SRCH-04`, e2e(기간 버튼 0개), draft-sync `SRCH-04/20/21/22`(12월 목록에서 검색 → 12월 5개만, 1월 제외) | PASS |
| SRCH-05 | 0/1/29/30/31/60/61, 마지막에 버튼 사라짐 | firebase `SRCH-05/06`, e2e(65개 → 30/60/65, 버튼 사라짐) | PASS |
| SRCH-06 | 청크 중간에서 끝난 페이지의 커서 | firebase `SRCH-06`(250개, 불규칙 패턴, 데모 결과와 비교) | PASS |
| SRCH-07 | 제목/본문/마음, 최신 마음 문맥, AND | firebase `SRCH-07`, `tests/archive.mjs`, e2e 문맥 줄 | PASS |
| SRCH-08 | NFC, 대소문자, 공백, 이모지, 200자, 정규식 아님 | firebase `SRCH-08`, `tests/archive.mjs` | PASS |
| SRCH-09 | 늦은 응답, 닫기, 계정 전환, 재시도 | draft-sync(1.5초 늦은 이전 응답 무시), e2e(조합 중 이전 결과 숨김), firebase(교체된 검색은 더 묻지 않음). 검색 중 계정 전환은 draft-sync `SRCH-04/20/21/22`(A의 1.5초 늦은 검색이 도는 중에 B로 전환 → B 화면에는 첫 프레임부터 A의 글이 한 번도 없음, B 검색은 B 것만) | PASS |
| SRCH-10 | 상세 왕복, 마음 작성 후 복귀, 스크롤·포커스 | draft-sync(41번째 결과 열고 복귀 → 요청 없이 같은 45개 + 포커스. 마음 추가 후 복귀 → 재검색, 개수 2), e2e 데모 왕복, draft-sync `SRCH-04/20/21/22`(검색 결과에서 연 일기를 삭제 → 같은 검색으로 복귀, 서버 재조회, 그 일기 없음, 휴지통에 있음) | PASS |
| SRCH-11 | A/B 분리, 커서, 비인증, 탈퇴 | firebase `SRCH-11` | PASS |
| SRCH-12 | 호출 예산, 시간, 분당 예산, 0건 위장 금지 | firebase `SRCH-12` 두 개(3,000개 중 가장 오래된 1개, 8초 제한, 분당 예산 → `search_limit`, 실제 앱 코드의 이어 묻기) | PASS. 2MiB 응답 제한은 코드 검토만(일기 최대 12,000자 × 30 ≈ 1.1MB라 정상 데이터로는 도달하지 않음) |
| SRCH-13 | URL·로그·저장소·통계에 검색어 없음 | firebase `SRCH-13`(console 가로채기), draft-sync(URL·localStorage·sessionStorage), e2e(URL) | PASS |
| SRCH-14 | 데모 sessionStorage 동작 | e2e `archive-e` 전체(데모), `snowflake-service`의 검색 | PASS |
| SRCH-16 | 동시 검색이 분당 예산을 넘지 않음, 인스턴스당 동시 검색 수 | firebase `SRCH-16` | PASS (수정 전 FAIL 재현: §13.1) |
| SRCH-17 | 마음이 많은 일기: 쪽 단위 읽기, 호출 상한, 정확성, 한 일기 초과 시 거절 | firebase `SRCH-17`(테스트 상한 600, 기본 3,000은 `SRCH-12`) | PASS (수정 전 FAIL 재현) |
| SRCH-18 | 손으로 만든 커서: 자기 일기 안에서만, 만료·크기 한도 | firebase `SRCH-18` | PASS (수정 전 FAIL 재현) |
| SRCH-19 | keepalive는 초안·일기 저장에만 | firebase `SRCH-19` | PASS (수정 전 FAIL 재현) |
| SRCH-23 | 글자 200%(390·320px), 키보드, 화면낭독기 알림 | e2e `SRCH-23` | PASS. 실기기 VoiceOver·TalkBack은 NOT_RUN, 320px 미만 페이지 확대는 §13.3 |
| SRCH-15 | 저장·마감·달력·도감·휴지통·꺼내보기 회귀 | 전체 `test:e2e` 104, `test:draft-sync` 34, `test:firebase` 72, `test:entry:e2e` (§7) | PASS (에뮬레이터·브라우저. 실기기 NOT_RUN) |

## 7. 실행한 명령과 결과 (2026-12-06, Windows 11, Node 22.15, 로컬)

| 명령 | 결과 | 비고 |
|---|---|---|
| `npm run check` | PASS | 구문·대비·디자인 계약·팝업·logic·drafts·entry·archive(SRCH 단위 포함)·glyph·motion·build·secrets |
| `npm run test:auth` | PASS 39/39 | |
| `node --test tests/access-contract.test.ts tests/toss-session-client.test.ts` | PASS 14/14 | |
| `npm run test:firebase` | PASS 72/72 | 기존 63 + 검색 9. `@perf` 제외 |
| `npm run test:search:perf` | PASS 1/1 | §8 표의 출처. 약 2.5분 |
| `npm run test:draft-sync` | PASS 34/34 | 기존 33(FETCH 개정 포함) + SRCH 1 |
| `npm run test:e2e` | PASS 104/104 | 검색 E2E 2개(데모) 포함. `@shots` 제외 |
| `npm run test:ait` | PASS 5/5 | **이 브랜치 전부터 실패하던 1건을 고쳤다**: PR #33 `ecc9b31`이 `VITE_AIT_REVIEW_BUILD: live ? '' : '1'`로 바꾼 뒤 정규식이 맞지 않았다. CI는 `test:ait`를 돌리지 않아 드러나지 않았다. 검사 내용(QR 샌드박스 = 검수 빌드)은 그대로 두고 정규식만 고쳤다 |
| `npm run test:real:failclosed` | PASS 1/1 | |
| `npm run bundle:ait:review` | PASS | 샌드박스 전용 `.ait`, sha256 `6544e9a3…e7c82f`. 업로드하지 않음 |
| `npm run test:entry:e2e` | PASS 2/2 | `bundle:ait:review` 뒤에 실행해야 한다. 처음에 순서를 거꾸로 해서 PR #33의 live-test 번들(브라우저에서는 연결 거부가 정상)을 대상으로 2건 실패했고, 순서대로 다시 돌려 통과했다 |
| `npm run check:secrets` | PASS | |
| 검수 캡처 `npx playwright test --project app --grep @shots` | PASS 3/3 | §12 |

실행하지 않은 것: `npm ci`(기존 `node_modules` 그대로 사용, 의존성 변경 없음), GitHub Actions(푸시 후 PR에서 확인), 실서버·실기기(BLOCKED).

## 8. 읽기·시간 측정 (에뮬레이터)

명령: `npm run test:search:perf` (`tests/firebase/archive-search.spec.ts`의 `@perf`). 기본 `test:firebase`와 CI에서는 제외했다(수 분 걸림).

- 데이터: 계정 하나에 일기 100 / 1,000 / 5,000개. 5년 넘는 날짜, 같은 날짜·같은 시각이 섞여 있고, 본문 길이는 0~200자다. 10번째 일기마다 마음 1개, 100번째마다 마음 5개.
- 일치율: 0.1% / 1% / 10% / 80% / 0%. '필터'는 검색어 없이 마음 필터만 켠 경우다(10%가 마음을 가짐).
- **읽기**: 서버가 Firestore에 요청한 문서 수다(`onSearchStats`, 숫자만). 결과가 없는 쿼리는 1로 센다(Firestore 과금 규칙과 같게). 에뮬레이터 수치이므로 **청구액이 아니다**. 실서버의 지연·요금은 측정하지 않았다(NOT_RUN, 승인된 실서버 검수에서 따로 측정해야 함).
- **시간**: 같은 PC에서 에뮬레이터와 함께 잰 앱→서버 왕복 합계다. 세 번 중 중앙값과 최댓값. 실서버나 휴대폰 시간이 아니다.
- '첫 페이지'는 앱이 결과 30개를 채우거나 끝까지 확인할 때까지 보낸 호출의 합이다. '전체'는 `더 보기`를 끝까지 누른 경우다.

### 최종 구현 (v3: 청크 30부터 늘림, 일치율 기반 크기, 마음 `in` 병렬)

| 일기 | 일치율 | 결과 | 첫 페이지 호출 | 첫 페이지 읽기 | 중앙값 ms | 최대 ms | 전체 호출 | 전체 읽기 |
|---|---|---|---|---|---|---|---|---|
| 100 | 0.1% | 1 | 1 | 114 | 264 | 673 | 1 | 114 |
| 100 | 1% | 1 | 1 | 114 | 164 | 182 | 1 | 114 |
| 100 | 10% | 10 | 1 | 114 | 137 | 175 | 1 | 114 |
| 100 | 80% | 90 | 1 | 70 | 105 | 107 | 3 | 173 |
| 100 | 0% | 0 | 1 | 114 | 109 | 126 | 1 | 114 |
| 100 | 필터 | 10 | 1 | 114 | 126 | 135 | 1 | 114 |
| 1,000 | 0.1% | 1 | 1 | 1,140 | 423 | 471 | 1 | 1,140 |
| 1,000 | 1% | 10 | 1 | 1,140 | 496 | 525 | 1 | 1,140 |
| 1,000 | 10% | 100 | 1 | 396 | 261 | 275 | 4 | 1,285 |
| 1,000 | 80% | 900 | 1 | 70 | 97 | 107 | 30 | 2,015 |
| 1,000 | 0% | 0 | 1 | 1,140 | 546 | 548 | 1 | 1,140 |
| 1,000 | 필터 | 100 | 1 | 396 | 292 | 293 | 4 | 1,300 |
| 5,000 | 0.1% | 5 | 3 | 5,700 | 4,833 | 5,134 | 3 | 5,700 |
| 5,000 | 1% | 50 | 2 | 3,377 | 3,005 | 3,042 | 3 | 5,700 |
| 5,000 | 10% | 500 | 1 | 396 | 634 | 709 | 17 | 6,481 |
| 5,000 | 80% | 4,500 | 1 | 70 | 253 | 347 | 150 | 10,203 |
| 5,000 | 0% | 0 | 3 | 5,700 | 4,643 | 4,676 | 3 | 5,700 |
| 5,000 | 필터 | 500 | 1 | 396 | 629 | 629 | 17 | 6,562 |

### 바꿔 가며 잰 결과 (같은 데이터, 같은 PC)

| 구현 | 5,000·0.1% 첫 페이지 | 1,000·0.1% 첫 페이지 | 5,000·80% 첫 페이지 / 전체 읽기 | 1,000·필터 첫 페이지 읽기 |
|---|---|---|---|---|
| v1: 청크 30 고정, 필터는 `entryIndex` 읽기, 호출당 1,000 | 6호출, 5,700읽기, 21.6초 | 2호출, 1,140읽기, 1.47초 | 70 / 10,203 | 600 |
| v2: 청크 30→240 두 배씩, 마음 `in` 병렬, 호출당 2,000 | 3호출, 5,700읽기, 4.4초 | 1호출, 1,140읽기, 0.40초 | 103 / 15,290 | 515 |
| **v3: v2 + 일치율로 다음 청크 크기 결정 (최종)** | 3호출, 5,700읽기, 4.8초 | 1호출, 1,140읽기, 0.42초 | **70 / 10,203** | **396** |

(v1의 5,000·0%와 5,000·필터는 측정 도중 구현을 바꿔 재지 않았다.)

### 해석
- **흔한 검색어**는 일기 수와 관계없이 첫 페이지 70읽기, 1호출이다. 결과 30개를 보이는 데 문서 약 70개를 읽는다.
- **드문 검색어나 결과 없음**은 계정 전체를 읽는다. 읽기 ≈ 일기 수 × 1.14다(마음 `in` 쿼리마다 최소 1읽기). 5,000개면 한 번에 5,700읽기, 호출 3번이다.
- 정확성은 모든 경우 데모 함수(`searchEntries`)의 전체 결과와 같았다(테스트에서 비교함).
- 사용자별 검색 예산(분당 20,000읽기, 인스턴스별)으로는 5,000개 계정에서 드문 검색을 1분에 약 3번까지 할 수 있다. 넘으면 '잠시 후 다시 검색해 주세요'가 나온다. 400ms 대기와 같은 요청 합치기로 타이핑 중의 요청 수를 줄였다.

### 게이트 판단 (명세 §5)
- 1,000개 이하: 드문 검색도 1호출, 에뮬레이터 0.5초 안팎이다. **통과로 본다.**
- 5,000개 드문 검색: 결과는 정확하지만 첫 화면까지 3호출, 에뮬레이터 약 5초, 5,700읽기다. **게이트 미달로 판단한다.** 실서버 지연은 재지 않았다.
- 서비스 시작일(2026-12-01) 기준으로 지금 사용자가 가질 수 있는 일기는 많아야 수십 개다. 그래서 **출시를 막는 문제는 아니지만**, 아래 조건 중 하나가 되면 Phase B로 넘어가야 한다.
  - 승인된 실서버 검수에서 첫 페이지 p95가 3초를 넘을 때. ponytail: 3초는 제안값이고 제품 결정이 필요하다.
  - 일기가 2,000개를 넘는 사용자가 생길 때.
  - 검색 읽기가 월 Firestore 읽기의 큰 비중을 차지할 때.

## 9. Phase B (설계만, 구현·배포 안 함)

| | A. 사용자별 n-gram 색인 | B. 사용자별 검색 투영(projection) 묶음 |
|---|---|---|
| 방식 | `users/{uid}/searchGrams/{gram}` → 일기 ID 목록. 후보를 원문으로 다시 확인 | `users/{uid}/searchBuckets/{n}`: 일기 수십 개의 정규화된 제목·본문·마음 텍스트를 정렬 순서대로 묶음. 검색은 묶음을 순서대로 읽고 서버에서 확인 |
| 5,000개 드문 검색 읽기 | 후보 수 + 원문 확인. 1글자 검색은 unigram이 필요해 목록이 거대해짐 | 묶음 수(예: 묶음당 50개면 100읽기 안팎). 지금보다 약 50배 적음 |
| 쓰기 비용 | 일기 하나 저장에 글자 조합 수백~수천 문서 갱신 | 저장할 때마다 묶음 하나를 다시 씀(최대 1MiB) |
| 정확성 위험 | n-gram 일치는 연속 부분문자열이 아님. 반드시 원문 재확인. 한글 1·2자 처리 | 모든 쓰기 경로가 같은 트랜잭션에서 묶음을 갱신해야 함 |
| 1MiB 제한 | 흔한 gram의 ID 목록이 넘침 | 일기 최대 12,000자 × 3바이트라 묶음을 크기로 나눠야 함 |
| 선행 조건 | 아래 B와 같음 + gram 정책 | **마음 쓰기를 서버 API로 옮김**(지금은 앱이 Firestore에 직접 씀) → Rules 변경. `commitEntry`, 삭제·복원·영구삭제·모두 삭제·탈퇴에서 묶음 갱신. 기존 데이터 백필 마이그레이션. 텍스트 사본이 하나 더 생기므로 삭제 경로 검증(`users/{uid}` 재귀 삭제에 포함됨) |
| 판단 | 쓰기 폭증과 1글자 검색 때문에 **권장하지 않음** | **권장안.** 조건(§8)이 되면 별도 명세·승인 후 구현 |

C(외부 검색 서비스, Enterprise 전환)는 새 제품·비용 승인이 필요해 검토하지 않았다. 이번 PR에서는 Phase B 코드, Rules, 색인, 마이그레이션을 **하나도 만들지 않았다.** 정확한 Phase A로 충분한 동안에는 쓰기 경로를 늘리지 않기 위해서다.

## 10. 배포 delta (승인 전 하지 않음)

| 대상 | 바뀌는 것 | 상태 |
|---|---|---|
| `diaryApi` | 새 경로 `POST /archive/search`. 같은 함수, 같은 서비스 계정, 같은 메모리·인스턴스 설정. 새 비밀값 없음 | BLOCKED (재배포 승인 필요) |
| Firestore 색인 | 없음. 기존 `(entryDate desc, createdAt desc)`와 `reflections.entryId` 단일 필드 자동 색인을 씀 | 변경 없음 |
| Rules | 없음(Admin SDK는 Rules를 거치지 않는다. 앱은 검색을 위해 Firestore를 직접 읽지 않는다) | 변경 없음 |
| 앱(`.ait`) | 새 검색 화면. 실서버 함수가 재배포되기 전에는 검색이 `검색할 수 없어요`로 실패한다(404 → unavailable). 기존 기능은 영향 없음 | BLOCKED (새 비공개 업로드 승인 필요) |

**순서**: `diaryApi` 재배포가 먼저, 그 다음 새 `.ait`다. 거꾸로 하면 검색만 실패하고 다른 기능은 영향이 없다.
배포 명령(실행하지 않음): `npx firebase-tools@15.37.0 deploy --only functions:dajeongrok:diaryApi --project dajeongrok-a5f49`

## 11. 남은 위험과 하지 않은 것

- **실서버**: `diaryApi` 재배포, 실제 Firestore 지연·요금, Query Explain, 토스 QR 실기기 검색 모두 NOT_RUN/BLOCKED. 에뮬레이터 읽기 수를 청구액으로 보면 안 된다.
- **5,000개 이상의 드문 검색**은 느리다(§8). Phase B는 설계만 했다.
- **분당 예산은 인스턴스마다 따로 센다.** 최대 10개 인스턴스라 전체 상한은 그 10배다. 공유 저장소 없이 정확한 전역 상한은 만들 수 없다(Redis 등 새 인프라는 도입하지 않았다). 한 인스턴스 안에서는 동시 요청도 예산을 넘지 못한다(§13.1).
- **커서는 서명하지 않았다.** 평가와 이유는 §13.2.
- **페이지 사이의 동시 수정**: 시점 고정 결과를 보장하지 않는다(§4).
- **30, 60개 경계**에서 마지막 `더 보기`가 새 결과 없이 끝날 수 있다(정확성 문제는 아님).
- 화면 E2E: 월 목록 안의 검색, 검색 중 계정 전환, 삭제 후 복귀, 글자 200%는 2차 검수에서 확인했다(§13.3). 실기기 VoiceOver·TalkBack은 NOT_RUN.
- `PeriodPicker` 컴포넌트와 `archivePeriods`는 쓰는 곳이 없지만 공통 소스와 연구 이력으로 남겼다.

## 12. 사용자 검수 방법

- 실제 React 화면 캡처(데모 데이터, 가상 일기): `docs/qa/assets/archive-search/`. 320·390·430px마다 4장이다: 검색을 막 연 흐린 상태 / 제목 일치 결과 / 덧붙인 마음 일치(문맥 줄) / 결과 없음.
- 직접 보기(데모, 서버 없음): `npm run dev` → '내가 남긴 칭찬 보기' → 돋보기. 데모는 이 기기 메모리에서 서버와 같은 규칙으로 검색한다.
- 서버 검색까지 보기(에뮬레이터, 가상 계정): `npm run test:draft-sync`가 쓰는 `node scripts/draft-sync-emulator.mjs`와 에뮬레이터 조합이다. 실서버는 `diaryApi` 재배포 승인 전에는 볼 수 없다.

## 13. 배포 전 안정성·보안·비용 검수 (2026-12-06, 2차)

PR #35 헤드 `6aa01e4` 위에서 기능을 늘리지 않고 검수만 했다. 실제 Firebase, `diaryApi` 배포, 실데이터, 토스 업로드는 이번에도 하지 않았다. 3초 p95와 2,000개 조건은 확정된 정책이 아니므로 자동 전환은 만들지 않았다(Phase B 설계만 유지).

### 13.1 재현한 위험과 수정

모두 **수정 전 코드에서 테스트를 먼저 돌려 실패를 확인**한 뒤 고쳤다.

| # | 위험 | 수정 전 재현 | 수정 | 수정 후 |
|---|---|---|---|---|
| 1 | 마음 `in` 쿼리가 개수 제한 없이 한 번에 읽음 (청크 최대 240개 일기의 마음 전부를 메모리로) | `SRCH-17`: 마음 110개씩인 일기 30개가 이어진 계정에서 한 호출이 마음 4,001 + 일기 90 = **4,091읽기**를 한 번에 읽음 | 쿼리당 50개씩 이어 읽기, 일기마다 개수와 '검색어가 든 가장 최근 마음' 하나만 보관, **호출당 3,000읽기 절대 상한**(대기 중인 쪽까지 미리 셈), 8초 제한을 마음 읽기에도 적용, 다 읽지 못한 일기부터 다음 호출, 한 일기도 끝내지 못하면 다음 호출은 1개씩, 일기 하나가 상한을 넘으면 `search_limit` | PASS: 결과가 기준 함수와 같음, 모든 호출이 상한 이하, 마음 120개 일기의 개수·최신 문맥 정확, 한 일기 초과는 거절 |
| 2 | 예산을 조회 **후** 차감 → 동시 요청이 모두 통과 | `SRCH-16`: 분당 예산 6,000에 동시 6건 → **13,206읽기**(2.2배) | 시작할 때 호출 상한 3,000을 먼저 예약, 끝나면 읽지 않은 만큼 반환(0 밑으로 내려가지 않음). 인스턴스당 동시 검색 4개, 넘으면 `search_limit`(1초 뒤) | PASS: 같은 조건에서 6,000 이하, 일부는 `search_limit`. 반환 뒤 같은 분에 다시 검색 가능 |
| 3 | 검색에도 `keepalive` | `SRCH-19`: `/archive/search`, `/entries/{id}/delete`에 `keepalive: true` | `keepalive`는 초안 시작·저장·닫기, 일기 저장 4개 요청만. 검색·삭제·조회는 일반 요청 | PASS |
| 4 | 커서 만료 시각 변조 | `SRCH-18`: 만료를 하루 뒤로 고친 커서를 받아들임 | 발급 +30분을 넘는 만료는 거절. 크기 힌트 `s`는 1~240 정수만 | PASS |
| 5 | 글자 200%에서 필터 이름 줄바꿈 | `SRCH-23`: 390·320px, 글자 200%에서 '마음이 담긴 칭찬'이 두 줄(높이 89px). v0.16에서 기간 필터를 없앤 뒤 2열 grid가 남아 필터가 폭의 절반 아래만 씀 | 1열로 변경(쓰지 않는 간격 토큰 2개 삭제) | PASS: 한 줄(48.6px) |
| 6 | 결과가 와도 화면낭독기에 알림 없음 | 코드 검토: 결과가 오면 '검색 중이에요' status가 사라지고 새 알림이 없음 | 개수 없는 숨은 status 한 줄 '찾은 칭찬을 보여 드려요.' | PASS (`SRCH-23`) |

**이유: keepalive.** 앱을 닫을 때 초안을 마지막으로 보내기 위한 것이다(`pagehide`/`visibilitychange`의 flush). 검색은 페이지가 사라지면 쓸모없는데도 서버 읽기를 계속 일으킨다. 또 브라우저는 keepalive 요청 본문을 모두 합쳐 64KB까지만 허용하므로, 검색이 그 몫을 차지하면 마지막 초안 저장이 거절될 수 있다.

**메모리 상한 (계산값, 측정 아님).** 검색 하나가 한 번에 들고 있는 문서는 일기 최대 240개와 마음 최대 400개(8묶음 × 50)다. 문서 최대 크기(일기 13,000자, 마음 12,000자, UTF-16)로 계산하면 원문 문자열만 약 16MB다. 인스턴스당 4개면 약 63MB에 SDK 객체 오버헤드가 더해진다. 256MiB 함수에서 정상 데이터(일기 수백 자, 마음 몇 개)는 이보다 훨씬 작다. 수정 전에는 마음 쪽 상한이 없었다. 실서버 메모리 사용량은 측정하지 않았다(NOT_RUN).

### 13.2 커서 보안 평가

- **안에 있는 것**: 확인한 마지막 일기의 날짜·작성 시각·ID, 필요하면 다음 청크 크기, 조건 해시, 만료 시각. base64url JSON이라 암호화되지 않았다. 앱 메모리에만 있고 URL·저장소·로그에는 남지 않는다(`SRCH-13`).
- **위조 가능성**: 해시 입력(uid, 검색어, 필터, 월, epoch)은 모두 앱이 아는 값이다. 그래서 사용자는 유효한 커서를 직접 만들 수 있다(`SRCH-18`에서 실제로 만들어 확인함). 해시는 비밀이 아니라 "다른 검색·다른 계정의 커서를 실수로 쓰지 않게" 하는 장치다.
- **실제 영향**:
  - 읽는 경로는 토큰의 uid로 정해지므로 다른 사용자의 데이터에는 닿지 않는다(`SRCH-11`, `SRCH-18`).
  - 호출당 상한·분당 예산·동시 수 제한은 커서와 관계없이 적용된다.
  - 만료는 30분을 넘길 수 없다.
  - 할 수 있는 최악은 자기 일기 일부를 건너뛰는 것이다. 앱은 이런 커서를 만들지 않으므로 손으로 요청을 만든 본인만 속는다.
- **비밀값 없이 서명할 수 있는가**:
  - 기존 `AUTH_UID_PEPPER`를 쓰려면 `diaryApi`에 그 비밀을 연결해야 한다. 비밀 접근 범위가 넓어지고 용도가 섞이며, 배포 때 IAM이 바뀐다.
  - 인스턴스마다 무작위 키를 쓰면 인스턴스가 늘어날 때 정상 커서가 무작위로 거절된다.
  - Firestore에 nonce를 저장하면 쪽마다 쓰기·읽기가 늘어 비용이 든다.
  - **결론**: 위치 정보만 담은 커서에 서명해도 얻는 보안 이득이 없어 서명하지 않는다. 커서가 위치 이상을 담게 되면 그때 서버 비밀값으로 서명한다. 이 내용을 코드 주석에도 남겼다.

### 13.3 화면 검수 추가

| ID | 환경 | 확인한 것 | 상태 |
|---|---|---|---|
| draft-sync `SRCH-04/20/21/22` | 에뮬레이터 실서버 경로 + Chromium | 12월 목록에서 검색 → 12월 5개만. 결과에서 연 일기 삭제 → 같은 검색으로 돌아와 서버 재조회, 그 일기 없음, 휴지통에 있음. A의 1.5초 늦은 검색이 도는 중 B로 전환 → B 화면 첫 프레임부터 A 글 없음, 기기 저장소에도 없음, B 검색은 B 것만 | PASS |
| e2e `SRCH-23` | 데모 + Chromium, 글자 200% (`html` 32px, 모든 크기가 rem) | 390·320px: 가로 넘침 없음, 입력·닫기·필터가 화면 안, 닫기·필터 높이 44px 이상, 입력칸 120px 이상, 필터 이름 한 줄, 결과·없음 상태 알림(role=status), Tab이 대화상자 안에서만 돎, Esc로 닫으면 검색 버튼에 포커스 | PASS |
| 페이지 확대 200% (390px 폰 → 195 CSS px, 320px 폰 → 160 CSS px) | Chromium 측정 | 앱 전체가 `html { min-width: 320px }`라 모든 화면이 옆으로 밀린다. 검색 입력칸은 27px / 0px로 줄어든다. 검색만의 문제가 아니고 앱 전체의 최소 폭 정책(320px, WCAG Reflow 기준)이다. 임의 리디자인이 될 수 있어 바꾸지 않았다 | **NOT PASS, 제품 결정 필요** |
| 실기기 VoiceOver·TalkBack | 휴대폰 | role·이름·status/alert·포커스는 Chromium 접근성 트리로만 확인 | NOT_RUN |

### 13.4 `diaryApi` 재배포 영향 분석

- **지금 배포된 것**: 2026-12-06에 커밋 `859150b`의 함수 3개를 배포했다. PR #33 헤드 `5220dc2`의 `backend/`, `firebase.json`은 `859150b`와 같다(`git diff` 결과 없음).
- **PR #35가 바꾸는 서버 코드**:
  - `backend/drafts/archive-search.mjs`: 신규.
  - `backend/drafts/draft-api.mjs`:
    - `POST /archive/search` 경로를 추가했다.
    - `makeRateLimit`에 `weight` 인자를 추가했다. 기본값 1이라 기존 호출(분당 120회, 로그인 300회)은 동작이 같다. 0 밑으로 내려가지 않게 한 처리는 양수 가중치에서 아무 효과가 없다.
  - **바뀌지 않은 것**: `functions/index.mjs`, `package*.json`, `firebase.json`, Rules, 색인.
- **설정**: 같은 리전(서울), 메모리 256MiB, 제한 시간 30초, 인스턴스 최대 10개, 서비스 계정 `dajeongrok-functions@`. 새 비밀값·IAM·API 활성화는 없다.
- **기존 사용자에게 생기는 일**:
  - 새 리비전으로 바뀌는 순간 첫 요청은 콜드 스타트다.
  - 메모리 안의 분당 제한 창이 초기화되어, 그 1분 동안은 한도가 한 번 더 생길 수 있다.
  - 진행 중인 요청은 이전 리비전에서 끝난다.
  - 지금 올라가 있는 비공개 `.ait`(`ecc9b31`)는 `/archive/search`를 부르지 않으므로 검색 동작이 그대로다(기기 안 검색).
- **새 부하**: 새 `.ait`가 나온 뒤에만 생긴다. 검색 한 번은 호출당 최대 3,000읽기다. 사용자당 분당 최대 20,000읽기(인스턴스별)를 쓸 수 있다.
- **색인 (실서버 미검증)**: 에뮬레이터는 색인을 검사하지 않는다.
  - 일기 쿼리는 배포된 복합 색인 `(entryDate desc, createdAt desc)`를 쓴다. `__name__ desc`는 마지막 필드 방향을 따른다.
  - 마음 쿼리(`entryId in` + 문서 ID 순서 + `startAfter`)는 `reflections.entryId` 자동 단일 필드 색인을 쓴다. `body`만 제외되어 있다.
  - 첫 실서버 확인에서 반드시 볼 항목이다. 실패하면 검색만 503 `unavailable`이 된다.
- **`tossAuth`, `dailyCleanup`**: 재배포하지 않는다(`--only functions:dajeongrok:diaryApi`). 코드도 바뀌지 않았다.

### 13.5 전체 API 회귀

`diaryApi`의 모든 경로와 앱이 Firestore를 직접 읽고 쓰는 Rules 경로를 최종 코드로 다시 돌렸다(§13.8).

| 경로 | 테스트 |
|---|---|
| `GET /account`, `POST /account/{delete-all,withdraw,rejoin,notice}` | `test:firebase`(draft-api, account, withdraw), `test:draft-sync`(REAL-04, WD, PRIV, INTRO) |
| `POST /draft-sessions`, `GET/PUT /drafts/{slot}`, `POST /drafts/{slot}/close` | `test:firebase`(draft-api), `test:draft-sync`(DD-02~22, DATEWIN, FREEZE) |
| `POST /entries/commit`, `POST /entries/{id}/delete`, `GET /entries/operations/{id}` | `test:firebase`, `test:draft-sync`(DD-13, REAL-01/02, RATE-04) |
| `PUT /preferences/boundary-hour` | `test:firebase`, `test:draft-sync`(day boundary) |
| `GET /trash`, `POST /trash/{id}/{restore,purge}` | `test:firebase`, `test:draft-sync`(REAL-01 TRASH-UI) |
| `POST /archive/search` | `test:firebase`(SRCH 13개), `test:draft-sync`(SRCH 2개), `test:e2e`(데모 3개) |
| Rules (일기·색인·마음·설정 직접 읽기/쓰기) | `test:firebase`(rules) |
| 토스 로그인 | `test:auth` |

### 13.6 배포 직후 확인 (승인 뒤, 가상 계정만)

1. `npx firebase-tools@15.37.0 deploy --only functions:dajeongrok:diaryApi --project dajeongrok-a5f49`. 종료 코드 1이 Artifact Registry 정리 정책 경고 때문인지 따로 확인한다(이전 배포와 같음).
2. 가상 계정으로 기존 흐름을 한 번씩 확인한다: 시작(`GET /account`) → 초안 저장 → 일기 저장 → 삭제 → 휴지통 복원.
3. 새 `.ait`를 승인받아 올린 뒤, 가상 일기 몇 개로 검색어 / 마음 필터 / 월 목록 검색을 확인한다. 함수 로그에 검색어나 본문이 없는지 본다(요청 줄에는 경로만 남는다).
4. 콘솔에서 `diaryApi`의 5xx 비율과 Firestore 읽기 그래프를 하루 본다.

### 13.7 롤백 절차

**언제**: 검색이 아닌 경로에서 오류가 늘 때, 검색 5xx가 계속될 때, 읽기 비용이 튈 때.

1. **빠른 되돌리기 (콘솔, 몇 분)**: Google Cloud 콘솔 → Cloud Run → 서울 리전의 `diaryApi` 서비스 → 버전 → 이전 버전에 트래픽 100%. (2세대 함수는 Cloud Run 서비스다. 서비스 이름은 콘솔에서 확인한다.) 다음 `firebase deploy`가 이 설정을 다시 덮으므로, 이어서 2번을 한다.
2. **소스 되돌리기 (정식)**: 지금 배포본과 같은 `5220dc2`로 깨끗한 작업 트리를 만든다.
   ```
   git worktree add ../praise-diary-rollback 5220dc2
   # backend/.env.dajeongrok-a5f49 (ALLOWED_ORIGINS 값, git 제외 파일)를 새 트리의 backend/로 복사. 내용은 출력하지 않는다
   cd ../praise-diary-rollback/backend && npm ci && cd ..
   npx firebase-tools@15.37.0 deploy --only functions:dajeongrok:diaryApi --project dajeongrok-a5f49
   ```
3. **앱**: 새 `.ait`를 올린 뒤 함수만 되돌리면, 새 앱의 검색만 '검색할 수 없어요'가 된다(404). 저장·초안·휴지통은 영향이 없다. 필요하면 토스 콘솔에서 이전 비공개 배포(`01a24709…`)로 되돌린다.
4. **데이터**: 검색은 아무것도 쓰지 않는다. 되돌릴 데이터가 없다.

### 13.8 실행한 명령과 결과 (2차, 최종 코드)

| 명령 | 결과 | 비고 |
|---|---|---|
| `npm run check` | PASS | |
| `npm run test:auth` | PASS 39/39 | |
| `npm run test:firebase` | PASS 76/76 | 1차 72 + SRCH-16~19 4개. `@perf` 제외 |
| `npm run test:draft-sync` | PASS 35/35 | 1차 34 + `SRCH-04/20/21/22` |
| `npm run test:e2e` | PASS 105/105 | 1차 104 + `SRCH-23` |
| `npm run test:ait` | PASS 5/5 | |
| `npm run test:real:failclosed` | PASS 1/1 | |
| `npm run bundle:ait:review` | PASS | 샌드박스 전용 `.ait`, sha256 `9f51d29e…82aefce2`. 업로드하지 않음 |
| `npm run test:entry:e2e` | PASS 2/2 | `bundle:ait:review` 다음에 실행 |
| `npm run check:secrets` | PASS | 440개 파일 |
| `npm run test:search:perf` | PASS 1/1 | 아래 |
| 검수 캡처 `--grep @shots` | PASS 3/3 | 다시 찍은 12장이 1차와 바이트까지 같다: 보통 글자 크기에서는 화면 변화가 없다 |
| 수정 전 코드에서 새 테스트 | FAIL 4/4 (의도한 재현) | SRCH-16 13,206읽기, SRCH-17 4,091읽기, SRCH-18 만료 위조 수락, SRCH-19 검색 keepalive. SRCH-23 필터 줄은 CSS만 되돌려 FAIL 확인 |

**성능 재측정**: 18개 행 모두 **읽기 수가 §8과 정확히 같다**. 정상 데이터에서는 30개 묶음의 마음이 50개를 넘지 않아 쪽 나누기가 추가 비용을 만들지 않는다. 시간은 이번이 더 빨랐지만(5,000·0.1% 첫 페이지 중앙값 4,833 → 3,129ms), 같은 PC에서도 실행마다 흔들리는 범위라 이번 변경의 효과로 보지 않는다. 게이트 판단(§8)은 그대로다.

### 13.9 정하지 않은 값

`SEARCH_CALL_READS` 3,000, `SEARCH_NOTE_PAGE` 50, `SEARCH_PARALLEL` 4는 256MiB와 에뮬레이터 측정을 기준으로 내가 정한 보수적인 값이다. 실서버 지연·메모리를 측정한 뒤 조정해야 한다. 3초 p95와 2,000개 기준도 제안값이다.
