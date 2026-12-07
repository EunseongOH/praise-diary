# 실서버 연결 준비와 출시 전 P0 안정화 (2026-12-05)

이 작업은 PR #32(`feat/withdraw-privacy-fetch-20261205`, `748e6f4`) 위의 `feat/firebase-live-readiness-20261205` 브랜치에서 했다.

상태 표기:
- `PASS`: 실행해서 확인했다.
- `FAIL`: 실패했다.
- `BLOCKED`: 승인이나 외부 조건이 필요하다.
- `NOT_RUN`: 실행하지 않았다.

**실제 Firebase(`dajeongrok-a5f49`)에는 읽기만 했고 아무것도 바꾸지 않았다.** 실제 서버에서 확인할 항목은 모두 BLOCKED다. 필요한 외부 변경은 `docs/backend/live-approval-request-2026-12-05.md` 한 곳에 묶었다.

## 1. 실제 프로젝트 상태 (읽기만)
요약하면 다음과 같다. 자세한 내용은 승인 요청서 §0에 있다.
- 결제: Blaze
- Firestore: 서울, 삭제 보호 켜짐
- 배포된 Rules: 저장소의 Rules와 같음
- 복합 색인: 2개 READY
- TTL: 없음
- Firebase Auth: 시작되지 않음
- 함수·Secret Manager·Scheduler·IAM Credentials API: 꺼져 있음
- 예산 알림: Budget API가 꺼져 있어 확인하지 못함

**Auth 초기화 방법**
- CLI의 `deploy --only auth`는 로그인 제공업체를 켜는 기능뿐이다.
- `identityPlatform:initializeAuth`는 프로젝트를 Identity Platform(별도 제품·요금)으로 바꾼다.
- 그래서 콘솔에서 '시작하기'를 한 번 누르는 것이 안전한 유일한 방법이다(제공업체는 켜지 않음). 사용자에게 이 한 가지만 요청한다.
- **2026-12-06 사용자가 시작했다.** 읽기만 해서 확인한 결과: 설정 200(`CONFIGURATION_NOT_FOUND` 해소), `subtype: FIREBASE_AUTH`, 모든 로그인 제공업체 꺼짐, 사용자 0명. 커스텀 토큰 로그인은 제공업체 없이 동작한다.

## 2. 환경 분리

| 환경 | 켜는 법 | 데이터 | 방어 |
|---|---|---|---|
| demo | 기본 빌드 | sessionStorage | 서버에 연결하지 않음 |
| emulator | `VITE_DRAFT_SYNC_EMULATOR=1` | `demo-dajeongrok-local` 에뮬레이터 | 테스트 도우미가 에뮬레이터·demo 프로젝트가 아니면 실행을 거부 |
| live-test | `VITE_BACKEND=firebase` + `VITE_LIVE_TEST=1` | `dajeongrok-a5f49`, 가상 일기 | 모든 화면 위에 '비공개 테스트' 표시 |

실제 빌드(`realConfig.ts`)는 다음 경우 시작하지 않는다. 데모로 바뀌지 않고 오류 화면을 보여준다.
- 값이 하나라도 없을 때
- `dajeongrok-a5f49`가 아닌 프로젝트일 때
- 에뮬레이터 설정이 같이 있을 때
- live-test가 아닌데 약관·처리방침 HTTPS 주소가 없을 때. 즉 **약관 없이 실제 사용자용 빌드를 만들 수 없다.**

## 3. 탈퇴 전 토큰 차단 (Phase 2)

| | A. Rules에서 계정 상태 확인 | **B. 재가입 세대별 UID (선택)** |
|---|---|---|
| 방법 | 모든 규칙에서 `get(userLifecycle/uid)`로 상태와 로그인 시각 비교 | 탈퇴하면 세대가 올라가고, 다음 로그인은 새 UID `u_…_g1` |
| 읽기 비용 | **모든 클라이언트 요청마다 +1회**(앱 시작 7 → 약 14) | 로그인마다 +1회(서버) |
| 이전 토큰 | 상태를 읽어서 거부 | 새 경로는 UID가 달라 원래 닿지 않음 |
| 기존 사용자 | 영향 없음 | 영향 없음(세대 0 = 기존 UID, HMAC 비밀값 그대로) |
| 복잡도 | Rules 전체 수정 | 로그인 함수 + 서버 API, Rules 변경 없음 |
| 한계 | — | 탈퇴한 옛 UID 경로에 이전 토큰이 1시간 안에 설정 문서를 쓸 수 있음(본문 없음). 보존 기한에 정리 작업이 지움 |

B를 고른 이유:
- 새 기록이 물리적으로 다른 경로에 있다.
- 화면 조회 비용이 늘지 않는다.
- Rules를 바꾸지 않는다.

구현:
- `authGenerations/{기준 UID}`: 서버 전용
- `makeFirebaseSessionIssuer`: 로그인할 때 세대를 1회 읽음
- `withdraw`: 같은 트랜잭션에서 세대를 올림
- `rejoin`: 세대 1 이상인 빈 UID만 받음
- `sweepExpired`: 보존 기한에 옛 경로·Auth 사용자를 다시 지우고, 쓰이지 않는 세대 기록을 지움

앱: 재가입이 실패하면 다음 버튼은 새로 로그인한 뒤 다시 묻는다. 같은 페이지에서 다시 시도해도 Firebase가 두 번 초기화되지 않게 고쳤다. 이전 코드는 '다시 시도' 때 `duplicate-app` 오류가 날 수 있었다.

## 4. 첫 안내 전 서버 전송 차단 (Phase 3)
- 흐름은 그대로다: 스플래시 → 홈 → 작성 → 첫 저장 때 안내 → 서버 저장.
- 안내를 확인하기 전에는 초안 자동 저장이 서버로 가지 않고 기기에만 남는다(`draftSync`가 `notice`를 매번 확인).
- 서버도 `PUT /drafts`를 428로 거부한다. 작성 세션(`POST /draft-sessions`)은 날짜만 보내므로 허용한다.
- 안내를 닫거나 확인이 실패해도 글은 그대로다. 다른 기기는 서버에 있는 초안만 복원한다.
- 버전이 바뀌면 "안내 내용이 바뀌어 다시 확인해 주세요."를 함께 보여준다.
- **법적 '동의'는 받지 않는다.** 별도 동의가 필요한지는 법무 검토 결과에 따른다(`docs/legal/data-inventory-and-review-2026-12-05.md` §3). 필요한 동의가 정해지면 그 항목을 선택할 수 있는 동의로 따로 만든다. 문구를 추정해서 만들지 않았다.

## 5. 약관·처리방침 (Phase 4)
- 초안 3개를 작성했다. 모두 '법무 검토 필요'이고, 운영자가 채울 칸은 `[운영자 확인]`으로 표시했다.
  - `docs/legal/terms-draft.md`
  - `docs/legal/privacy-policy-draft.md`
  - `docs/legal/data-inventory-and-review-2026-12-05.md`(항목·근거·보유·파기·고지/동의 검토표)
- 화면: 설정 > 서비스 정보에 '이용약관', '개인정보 처리방침' 줄을 추가했다.
  - 각 페이지는 `VITE_TERMS_URL`/`VITE_PRIVACY_URL`(HTTPS)이 있을 때만 링크를 보여준다.
  - 주소가 없으면 '정식 출시 전에 볼 수 있어요'를 보여준다. 초안을 실제 약관처럼 보여주지 않는다.

## 6. 휴지통·탈퇴 파기 (Phase 5, 6)
- **마음 500개 한도를 없앴다.**
  - 삭제와 복원은 마음을 건드리지 않는다(복원 개수는 `count()`).
  - 파기는 마음을 400개씩 지운 뒤 일기를 지운다.
  - 사용자가 바로 지우는 중이면 `purging` 표시로 복원을 막는다.
- **TTL은 쓰지 않는다.** TTL로는 일기와 마음을 함께 지울 수 없어 `dailyCleanup` 하나로 정리한다. `reflections.purgeAt` 색인 설정도 뺐다.
- 탈퇴 기록 보존 기간은 `WITHDRAWAL_RETENTION_DAYS`(함수 설정 한 곳)로 관리한다. 183일은 초기 검토안이다.
- 관리자 접근: Rules가 `withdrawalEvents`·`userLifecycle`·`authGenerations`를 모든 앱에 막는다. 콘솔 접근은 프로젝트 소유자 계정 1개뿐이다. 운영자용 조회 화면은 만들지 않았다.

## 7. 조회 (Phase 7)
예시 계정은 일기 42개(12월 40, 1월 1, 2월 1)이고 오늘은 2월이다. 읽기 수는 에뮬레이터에서 기기 쪽 Firestore 읽기만 센 값이다.

| 시점 | PR #32 전 | PR #32 | 지금 |
|---|---|---|---|
| 앱 시작 | 47 | 7 | **7** |
| 1월 달력 / 1월 5일 | 0 / 0 | 1 / 2 | 1 / 2 |
| 전체 목록 첫 쪽 | 0 | 61 | **60**(이미 아는 마음 개수는 다시 읽지 않음) |
| 꺼내보기 첫 번째 | 0 | 44 | 44(색인 42 + 일기 1 + 마음 1) |
| 꺼내보기 두 번째 | 0 | 44 | **2**(색인은 변경 전까지 다시 읽지 않음) |
| 도감 | 0 | 84 | **40**(색인은 꺼내보기와 공유, 본문은 작품이 있는 12월만) |

'지금' 열은 draft-sync `FETCH-…` 테스트에서 잰 값이다. PR #32 열의 두 번째 꺼내보기(44)와 도감(84 = 일기 42 + 색인 42)은 그때 코드에서 계산한 값이다.

- 꺼내보기
  - 공정성: 전체 색인에서 고르는 방식은 그대로다. 같은 기록이 연달아 나오지 않는 규칙도 유지한다.
  - 저장·삭제·복원이 있으면 색인을 다시 읽는다. 다른 기기에서 지운 기록이 뽑히면 다음 뽑기 때 다시 읽는다.
- 도감
  - 타일은 색인(날짜·작품 제외 여부, 본문 없음)으로 그린다.
  - 본문은 실제 작품이 있는 달(12월 눈꽃)만 읽는다.
  - 서버에 작품 이미지를 저장하지 않는다.
  - 1월부터 작품이 생기면 그 달의 본문도 읽어야 하므로, 그 전에 경량 스냅샷(spec 41)이 필요하다(코드에 ponytail 주석).
- 검색은 그대로다(처음 열 때 전체를 읽음, 정확도 유지). 다른 방식과 비교:

| 방식 | 읽기 | 정확도 | 개인정보 |
|---|---|---|---|
| 지금: 열 때 전체 읽기 | 2N회, 세션당 1번 | 그대로 | 기기 메모리에만 |
| 기기 영구 캐시 + 변경분만 읽기 | 변경분만 | 그대로 | 본문이 기기 저장소에 남음. 계정 전환·탈퇴 때 지워야 함 |
| 서버 검색 API | 서버가 2N회 읽음(같음) | 그대로 | 본문이 함수 메모리를 지남 |
| Firestore 토큰 색인 | 적음 | 부분 일치 불가(한국어) | 본문 조각이 색인 문서로 복제됨 |
| 외부 검색 서비스 | 적음 | 좋음 | **사용하지 않음**(원문 외부 전송) |

  기록이 수천 개가 되기 전까지는 지금 방식을 유지한다. 그 뒤에는 '기기 캐시 + 변경분'을 검토한다.

## 8. 함수 배포 준비 (Phase 8)
실제 함수 진입점을 불러와 설정을 출력했다(로컬). `dailyCleanup.run()`은 에뮬레이터에서 실행했다.

| 함수 | 리전 | 최소/최대 | 메모리·시간 | 실행 계정 | 비밀값 | 공개 |
|---|---|---|---|---|---|---|
| `tossAuth` | asia-northeast3 | 0 / 5 | 256MiB·30초 | `dajeongrok-functions@` | 3개 | public(아래 검증) |
| `diaryApi` | asia-northeast3 | 0 / 10 | 256MiB·30초 | 같음 | 없음 | public(아래 검증) |
| `dailyCleanup` | asia-northeast3 | 0 / 1 | 256MiB·540초 | 같음 | 없음 | Scheduler 04:30 Asia/Seoul |

- 공개 함수가 막는 것
  - 토스 1회용 코드를 mTLS로 서버에서 확인한다.
  - Firebase ID 토큰과 custom 로그인 방식을 확인한다.
  - 계정·세대·소유권을 확인한다.
  - CORS는 정확한 출처만 허용한다. 출처는 인증으로 쓰지 않는다.
  - 128KB 본문 제한
  - 사용자별 분당 120회
  - 본문 없는 로그
- Admin SDK는 Rules를 우회하므로 서버가 모든 요청의 소유자를 토큰에서만 가져온다.
- 최대 인스턴스 5/10은 비공개 테스트에 충분하고 폭주 비용을 묶는다. 공개 출시 전에 실제 사용량으로 다시 정한다.

## 9. 검수 결과
실행 명령(로컬 Windows, 같은 작업 트리):

| 명령 | 결과 |
|---|---|
| `npm run check` | PASS |
| `npm run test:auth` | PASS 38/38 |
| `npm run test:firebase` | PASS 63/63 |
| `npm run test:draft-sync` | PASS 33/33 |
| `npm run test:e2e` | PASS 103/103 |
| `npm run test:ait` | PASS 5/5 |
| `npm run test:real:failclosed` | PASS 1/1 |
| `npm run bundle:ait:review` | PASS(번들 생성. 업로드하지 않음) |
| `npm run test:entry:e2e` | PASS 2/2 |
| `npm run check:secrets` | PASS |
| 함수 진입점 불러오기 + `dailyCleanup.run()`(에뮬레이터) | PASS. 만료된 일기·마음 삭제, 남은 기한의 일기 유지, 로그는 개수만 |

### 새로 자동화한 항목

| 항목 | 결과 | 테스트 |
|---|---|---|
| 탈퇴 전 토큰으로 탈퇴 후 조회 거부 | PASS | `AUTH-GEN, WD-12/14`(실서버처럼 1시간 안의 토큰으로) |
| 재가입 후 이전 토큰으로 새 기록 읽기·쓰기·삭제 거부 | PASS | 같음(Rules와 API 모두) |
| 다른 기기의 기존 세션 | PASS | 같음 |
| 세대 변경과 동시에 로그인 | PASS | `AUTH-GEN: … at the same moment …` |
| 탈퇴 도중 서버 오류·재시도 | PASS | 같음 |
| Auth 사용자 삭제 후 DB 처리 실패 | PASS | 같음 |
| DB 처리 후 응답 유실 | PASS | 같음 + 앱 `withdraw_unknown` |
| 새 세대 정상 로그인, 빈 계정 | PASS | `AUTH-GEN, WD-12/14`, draft-sync `WD-01..10/12` |
| 보존 기한 뒤 세대 기록 정리 | PASS | `AUTH-GEN: after the retention …` |
| 첫 안내 전 서버 초안 전송 차단 | PASS | `PRIV-…/08`(서버·화면) |
| 마음 600개 삭제·복원·파기·정리 | PASS | `TRASH-05/07: a diary with 600 reflections …` |
| TRASH-06 미접속 사용자 자동 정리 | PASS(에뮬레이터) | `TRASH-04..07/10` + 함수 진입점 실행. **배포된 일정은 BLOCKED** |
| FETCH-07 도감 | PASS | FETCH 테스트(40회) |
| FETCH-08 꺼내보기 | PASS | 44 → 2 |
| FETCH-09 중복 요청 제거 | PASS | 두 번째 꺼내보기와 도감이 색인을 다시 읽지 않음 |
| FETCH-11 지연·오프라인·로딩 | PASS | `FETCH-11`(2초 지연 뒤 연결 끊김 → 로딩 → 오류·다시 불러오기 → 복구) |
| RATE-04 429 | PASS | `RATE-04`(글 유지, 안내, 다음 시도 1회 저장) |
| 실제 빌드 설정 방어 | PASS | `entry-visit.test.ts` |
| 전체 검색·도감 캐시 무효화 | PASS(코드 + 기존 테스트) | 변경 시 `index` 키를 지움. 검색은 `REAL-01`, `FETCH-…`. 도감 무효화 전용 테스트는 NOT_RUN |

### 일시 실패 조사: `snowflake-motion.spec.ts:78`
- 2026-12-05 한 번 실패했다. 화면에 돌아온 뒤 5초 안에 캔버스가 보이지 않았다. 그 실행은 평소(8.6분)보다 6배 느린 54.8분이 걸렸다.
- 다시 실행했지만 재현하지 못했다.
  - CPU 제한 없이 5회, 6배 제한 5회, 20배 제한 3회: 13회 모두 통과
  - 그 뒤 전체 실행 2회와 CI 1회도 통과
- **원인은 확정하지 못했다.** 브라우저 CPU 제한으로는 재현되지 않았으므로, 기기 전체의 부하(GPU·프로세스)가 의심된다. 테스트는 바꾸지 않았고 계속 지켜본다.

### 실서버·실기기 (모두 BLOCKED 또는 NOT_RUN)
- BLOCKED(승인 필요)
  - 토스 QR 로그인, 저장·종료·복원, 다른 기기 동기화
  - 실제 토큰 만료와 탈퇴 후 차단, 정리 일정, 비용 측정
- NOT_RUN
  - 화면 낭독기, 한국어 IME, 토스 뒤로가기, 실기기 WebView

## 10. 실서버 반영 (2026-12-06, 사용자 승인 항목 2~8)
모두 `dajeongrok-a5f49`에서 했다. 비밀값 원문은 열거나 출력하지 않았다.

| 항목 | 결과 | 근거 |
|---|---|---|
| 1 Auth 시작(사용자) | PASS | 설정 200, `FIREBASE_AUTH`, 로그인 제공업체 없음, 사용자 0명 |
| 2 API | PASS | 9개 켬(승인한 8개 + 서비스 계정을 만드는 데 필요한 `iam`). 배포 도구가 `firebaseextensions`, `storage`도 켜고 Pub/Sub·Eventarc 서비스 ID를 만들었다(비용 없음) |
| 3 서비스 계정 | PASS | `dajeongrok-functions@` 1개. 역할은 `datastore.user`, `firebaseauth.admin`, 자기 자신의 Token Creator, 비밀 3개의 `secretAccessor`(배포가 부여)뿐 |
| 4 비밀값(사용자) | PASS | 3개 모두 v1 ENABLED, 자동 복제. 접근 권한은 함수 계정만 |
| 5 색인 | PASS | `trash.purgeAt` 컬렉션 그룹 색인. Rules 릴리스는 그대로(2026-12-04 ruleset) |
| 6 함수 | PASS | 3개 ACTIVE, 서울, 최소 0 / 최대 5·10·1, 전용 계정. Scheduler 작업 1개(04:30 Asia/Seoul, OIDC=함수 계정, 재시도 0). `dailyCleanup`은 함수 계정만 호출 가능, 나머지 둘은 공개(앱 수준 인증) |
| 6 IAM 변화 | 확인 | 배포 전후 프로젝트 IAM 비교: Google 관리 계정 3개만 추가됨(Artifact Registry·Firebase Extensions 서비스 에이전트, Google APIs 서비스 에이전트 `cloudservices`의 editor). 우리 함수 계정의 권한 확대 없음 |
| 7 `.ait` | PASS(업로드) | 커밋 `ecc9b31`, sha256 `89806a41…3d95025`, deploymentId `01a24709-7b25-779e-9bea-7e16e93f16b4`, 비공개 링크만. PR #28의 deploymentId는 그대로 |
| 8 실서버 검수 | 일부 | 아래 |

### 실서버에서 확인한 것 (기기 없이)

| 검사 | 결과 |
|---|---|
| diaryApi: 출처 없음 / 다른 출처 | 403 / 403 |
| diaryApi: 토큰 없음 / 가짜 토큰 | 401 / 401(CORS 헤더는 허용 출처에만) |
| diaryApi: 사전 요청 | 204, 정확한 출처만 |
| tossAuth: 출처 없음 / GET / 신원 필드 추가 | 403 / 405 / 400 |
| tossAuth: 가짜 1회용 코드 | **401 `verification_failed`**: 토스와 mTLS 연결이 되고 토스가 코드를 거절함(인증서·키 정상) |
| dailyCleanup: 외부 호출 | 403 |
| Scheduler 수동 실행 1회 | 200, 로그에는 개수만 |
| 로그 | 앱 로그에 본문·코드·키 없음. 요청 로그(경로, 상태, IP)는 Google이 남긴다 |

**발견하고 고친 결함 (P0, 개인정보)**
- 증상: Cloud Functions 프레임워크는 `application/json` 본문을 우리 코드보다 먼저 해석한다. 깨진 JSON이면 본문 앞부분을 오류 로그에 남긴다. 네트워크에서 잘린 일기 저장 요청이면 일기 앞부분이 로그에 남을 수 있었다.
- 수정(`859150b`)
  - 앱은 요청 본문을 `application/vnd.dajeongrok+json`으로 보낸다. 서버 두 곳은 이 형식만 받는다(그 밖은 415).
  - 이 형식은 프레임워크가 해석하지 않고 그대로 넘긴다.
- 재배포 후 깨진 본문을 새 형식으로 보냈다. 우리 코드가 400 JSON으로 답했고 로그에는 남지 않았다.

**빌드 개선(`ecc9b31`)**
- `npm run bundle:ait:live-test`를 추가했다.
  - 실제 서버 + `VITE_LIVE_TEST=1`
  - 공개 웹 설정은 `.env.firebase.local`에서 읽고 출력하지 않는다.
  - 커밋되지 않은 변경이 있으면 거부한다.
- Windows 빌드의 `\` 파일 이름을 고쳤다. SDK가 `path.relative`로 이름을 만들기 때문이었다. 이제 Linux와 같은 이름이 된다.
- 저장소가 공개라서 실제 설정이 든 번들은 CI 산출물로 만들지 않았다.
- 업로드 전에 묶음 파일을 풀어서 확인했다.
  - 서버 비밀·PEM·에뮬레이터 코드가 없음
  - 일반 브라우저에서 열면 오류 화면만 보이고 외부 요청 0건

### 남은 것
- 토스 QR 실기기 검수: 사용자가 해야 한다. 체크리스트는 승인 요청서 §7.
- 실제 기기 출처(`private-apps.tossmini.com`)가 맞는지는 첫 QR 접속의 요청 로그로 확인한다.
- Artifact Registry 이미지 정리 정책이 없다. 배포마다 이미지가 쌓여 소액 과금이 늘 수 있다. 설정하려면 승인이 필요하다(`functions:artifacts:setpolicy`, 기본 1일 지난 이미지 삭제).
- 권장: Firebase 웹 API 키에 사용 범위 제한(필요한 Firebase API만). 하지 않았다.
- 예산 알림: 아직 확인하지 못했다.
