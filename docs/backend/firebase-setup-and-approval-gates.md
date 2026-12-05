# Firebase 로컬 검증과 승인 절차

## 로컬 테스트

Java 21 이상이 필요하다. CI와 같은 Node 24를 권장한다.

```bash
npm install
npm run test:firebase
```

- Auth·Firestore 에뮬레이터를 `demo-dajeongrok-local`로 실행한다. 프로젝트 ID나 에뮬레이터 주소가 다르면 테스트를 시작하지 않는다.
- 에뮬레이터의 custom token은 **실제 토스 사용자를 인증한 것이 아니다.**
- 운영 앱 화면은 아직 이 어댑터와 초안 API를 사용하지 않는다.

## 데이터 구조

`userLifecycle`을 뺀 사용자 문서는 모두 `users/{uid}/` 아래에 있다. `uid`는 화면에서 받지 않고 Firebase Auth 세션이나 서버가 확인한 ID token에서만 가져온다.

| 경로 | 내용 |
|---|---|
| `entries/{id}` | 일기 원문, `entryDate`, `createdAt`, `updatedAt`, `revision`, 선택 필드 `artworkExcluded`. **새 일기, 수정, 삭제는 서버만 할 수 있음** |
| `entryIndex/{id}` | 날짜, 버전, 마음 개수. **본문·제목·질문 없음.** 일기와 같은 트랜잭션에서 바뀜 |
| `reflections/{id}` | 덧붙인 마음. `entryId`로 일기와 1:N 연결 |
| `preferences/current` | 설정. 키 이름은 앱 계약과 같은 `reducedMotion`. **`boundaryHour`는 서버 API(`PUT /preferences/boundary-hour`)만 바꿀 수 있음** |
| `artworkSeen/{key}` | 소개를 본 작품. 키의 `/`는 `__`로 바꿈 |
| `trash/{entryId}` | 삭제한 일기(현재 본문 그대로)와 `deletedAt`, `purgeAt`(7일 뒤). 덧붙인 마음은 `reflections`에 그대로 남고 함께 복원된다. 파기할 때는 마음을 400개씩 먼저 지운 뒤 일기를 지운다(개수 제한 없음). 일기가 휴지통에 있는 동안 앱은 마음을 추가하거나 지울 수 없다(Rules가 일기와 개수를 확인). 사용자가 바로 지우는 중이면 `purging`이 붙어 복원되지 않는다. **서버 전용**(`GET /trash`로만 보여줌) |
| `drafts/{slot}` | 초안 원문. 새 글은 `new-current`, 수정은 `edit-{entryId}`. **서버 전용** |
| `writingSessions/{draftId}` | 서버가 날짜를 확인한 기록과 종료 표시. 원문 없음. **서버 전용** |
| `operations/{mutationId}` | 저장 완료 기록. 원문 없음. **서버 전용** |
| `/userLifecycle/{uid}` | 계정·콘텐츠 세대와 상태, 확인한 서비스 안내 버전(`notice`). 탈퇴하면 `withdrawnAt`, `dataDeleted`, `retentionUntil`(6개월, 초기 검토안)이 붙는다. 사용자 데이터를 지워도 초기화되지 않도록 `users` 밖에 둔다. **서버 전용** |
| `/authGenerations/{기준 UID}` | 탈퇴할 때마다 올라가는 세대 번호. 로그인 함수가 읽어 다음 UID(`u_…_g1`)를 정한다. **서버 전용**(Rules 기본 거부) |
| `/withdrawalEvents/{random}` | 탈퇴 사유만: `withdrawnOn`(날짜), `reasonCode`, 기타일 때만 `reasonDetail`(200자), `reasonPolicyVersion`, `retentionUntil`. **UID·시각·일기 내용 없음.** `reasonDetail`은 색인 제외. **서버 전용**(Rules 기본 거부) |
| `ideas/*`, `artworkCatalog/*`, `monthlySnapshots/*` 등 나머지 | **모두 차단**. 쓰는 코드가 없어 2026-12-04에 규칙에서 뺐다 |

본문, 제목, 질문, 마음은 검색할 필요가 없으므로 초안과 휴지통을 포함해 단일 필드 색인에서 제외한다. 초안과 작성 세션의 `expiresAt`도 제외한다. 매일 정리 작업이 쓰는 `trash.purgeAt` 컬렉션 그룹 색인을 `firestore.indexes.json`에 추가했다(**아직 배포하지 않음 — 승인 필요**). **TTL 정책은 쓰지 않는다**(2026-12-05 결정): 일기와 마음을 함께, 재시도 가능하게 지우는 것은 매일 정리 작업 하나로 충분하고, TTL은 마음을 따로 지울 수 없다.

### 초안에서 해결한 차이

| 초안 | 현재 |
|---|---|
| `reduceMotion` | `reducedMotion` |
| 일기 안의 `reflections` 배열 | 독립 문서 |
| 꺼내보기를 다시 잠글 수 있음 | 한 번 열리면 되돌리거나 바꿀 수 없음 |
| 모든 로그인 방식 허용 | custom token 로그인만 허용 |
| 실제 날짜인지, 미래인지 확인하지 않음 | 새 일기는 서버가 확인한 작성 세션이 있어야 저장 가능 |

### 초안·저장 API (배포하지 않음)

`backend/drafts/draft-api.mjs`가 Firebase ID token을 확인하고 Admin SDK 트랜잭션으로 처리한다. **Admin SDK는 Rules를 우회하므로 이 파일에서 모든 권한을 다시 확인한다.**

| 확인하는 것 | 방법 |
|---|---|
| 소유자 | custom token으로 로그인한 ID token의 UID만 사용. 정의하지 않은 요청 필드는 거부 |
| 날짜 | 새 글은 **가입한 달의 1일(2026-12-01보다 빠를 수 없음)부터 KST 오늘까지**만 허용. 세션 시작, 초안 저장, 일기 저장 때마다 서버 시각으로 다시 확인. 하루 경계 설정은 검사에 쓰지 않음. 수정은 원본 날짜만 허용 |
| 가입 시각 | 인증된 첫 `GET /account` 요청 때 `userLifecycle/{uid}.joinedAt`을 서버 시각으로 **한 번만** 기록. 클라이언트는 읽거나 쓸 수 없고 `earliestEntryDate`만 받음 |
| 12시간 | 서버가 **바뀐 내용**을 받은 시각부터 계산. 조회하거나 같은 내용을 다시 보내도 늘어나지 않음. TTL 삭제 여부와 관계없이 만료되면 거부 |
| 여러 기기 | 다른 기기가 저장한 새 버전이나 다른 초안을 덮어쓰지 않음 |
| 늦은 요청 | `draftId`별 종료 표시로 취소·저장한 초안이 다시 생기지 않게 함 |
| 저장 | 일기, 색인, 저장 완료 기록, 초안 종료를 한 트랜잭션에서 처리. 새 일기 ID는 `draftId`와 같아 중복 생성 불가 |
| 일기 삭제 | `POST /entries/{id}/delete`: 일기를 `trash`로 옮기고 색인과 그 일기의 수정 초안 본문을 지운다(한 트랜잭션). 마음은 남는다. 다른 기기가 먼저 고쳤으면 `revision_changed`. 이미 없으면 `deleted: false` |
| 휴지통 | `GET /trash`: 만료 전 목록(날짜, 제목, 본문 앞 80자, 남은 기간). `POST /trash/{id}/restore`: 7일 안이면 원래 날짜·본문·마음과 함께 복원하고 `revision`을 올린다(삭제 전에 시작한 수정 초안은 저장 불가). 만료면 `expired`. `POST /trash/{id}/purge`: 마음과 함께 바로 파기 |
| 만료 정리 | `GET /account`와 `GET /trash`가 만료된 항목을 마음과 함께 지운다(한 번에 20개). 앱을 다시 열지 않는 사용자는 매일 정리 작업 `sweepExpired`(함수 `dailyCleanup`, 04:30 KST)가 `purgeAt`이 지난 휴지통 일기와 그 마음을 지운다. 마음부터 지우고 일기를 마지막에 지우므로 반복·중단 후 재개해도 안전하다. **함수와 Cloud Scheduler 배포는 승인 필요.** |
| 전체 삭제 | `POST /account/delete-all`: `contentEpoch`를 먼저 올린 뒤 일기·색인·마음·휴지통·초안·세션·저장 기록을 삭제. `joinedAt`, 설정, 본 안내 기록은 유지. 이전 세대의 재요청은 거부 |
| 탈퇴 | `POST /account/withdraw {reasonCode?, reasonDetail?}`: 한 트랜잭션에서 계정을 `withdrawn`으로 바꾸고 사유를 `withdrawalEvents`에 남긴 뒤, `users/{uid}` 전체와 **Firebase Auth 사용자**를 삭제하고 `dataDeleted: true`를 기록한다. 사유는 없어도 된다(`skipped`). 다시 보내도 성공하고 사유는 한 번만 남는다. 중간에 실패하면 `dataDeleted: false`로 남아 재시도나 매일 정리 작업이 마무리한다. 화면: 설정 > 기록 관리 > 탈퇴하기 → 사유 → 최종 확인 |
| 재가입 | 탈퇴하면 `authGenerations`가 올라가, 같은 토스 사용자의 다음 로그인은 **새 UID**(`…_g1`)가 된다. 새 UID에는 계정이 없어 `GET /account`가 `withdrawn`을 돌려주고 **저절로 가입하지 않는다.** 앱이 '다정록을 다시 시작할까요?'를 묻고, 사용자가 고르면 `POST /account/rejoin`이 빈 계정을 만든다. 탈퇴 전 토큰(최대 1시간 유효)은 옛 UID라 새 경로를 읽거나 쓸 수 없고(Rules), API에서도 닫힌 계정으로 거부된다. 옛 UID로는 재가입할 수 없다 |
| 서비스 안내 | `GET /account`가 `notice {required, confirmed}`를 준다. `required`가 있으면 일기 저장(`commit`) 전에 `POST /account/notice {version}`으로 확인해야 하고, 서버 시각과 버전을 `userLifecycle.notice`에 남긴다. 확인 전에는 `notice_required`(428). 버전이 바뀌면 다시 확인한다. 확인 전에는 **초안도 서버로 보내지 않는다**(앱은 기기에만 보관, 서버는 `PUT /drafts`도 428) |

- **마감된 달의 작품에는 새 기록이 들어가지 않는다**([명세 48](../spec/48_Artwork_Close_by_Day_Boundary_and_Edit_Correction_2026-12-02.md)). 일기를 저장할 때 서버가 판단하며 요청으로 바꿀 수 없다. 서버 시각에 사용자의 하루 경계를 적용한 서비스 날짜가 다음 달이 되면 이전 달을 마감한다. 작성할 수 있는 날짜는 지금처럼 실제 KST 오늘까지다.
  - `artworkExcluded: true`: 달이 마감된 뒤 처음 저장한 글. 달력·목록·검색에만 나온다. 이후 수정해도 바뀌지 않고, 색인에도 있어서 본문을 읽지 않고 작품 일수를 셀 수 있다.
  - 작품에 들어간 일기를 마감 후 고치면 작품이 **최신 본문으로 정정**된다. 수정 전 본문은 어디에도 보관하지 않는다(PR #27의 `artworkBody` 폐기).
  - 하루 경계는 서버 API로만 바꾼다. 서버는 바꾸기 전 설정으로 이미 마감된 달을 `userLifecycle/{uid}.artworkClosedBefore`에 남기므로, 경계를 늦춰도 마감된 달이 다시 열리지 않는다. 가입 전에는 이 값을 쓰지 않아 가입 기록이 생기지 않는다.
- 48시간 상한과 날짜 예외(`continuesDraftId` 요청)는 없앴다. 12시간 동안 수정하지 않으면 초안이 만료되는 규칙은 그대로다.
- **가입 시각을 추정하지 않는다.** 일기 관련 데이터가 있는데 `joinedAt`이 없으면 새 글 저장을 막는다. 기존 글을 읽고 수정하는 것은 허용한다. 출시 전에 이런 계정이 있는지 확인하고, 있으면 실제 가입 시각을 관리자가 복구해야 한다. **복구 절차와 도구는 아직 없다.**
- **전체 삭제는 `contentEpoch`만 올리고 `joinedAt`은 그대로 둔다.** 삭제 도중 실패하면 새 세대는 남으므로, 앱을 다시 불러온 뒤 다시 삭제할 수 있다.
- **탈퇴는 `status: 'withdrawn'`과 `withdrawnAt`을 먼저 기록해 쓰기를 막고, 그다음 데이터를 지운다.** 재가입은 다음 세대의 새 UID에서만 할 수 있다. 그 경로는 한 번도 쓰인 적이 없어 이전 기록이 섞일 수 없다. 보존 기간이 끝나면 정리 작업이 세대 기록도 지우고(그 뒤 재가입한 세대가 없을 때), 그 뒤 돌아온 사용자는 완전히 새 사용자다.
- 날짜를 바꾼 뒤 이전 날짜의 응답이 늦게 오면 앱이 버린다. 이전 요청이 서버에 늦게 도착해 세션 날짜가 바뀌면, 서버가 다른 날짜로 저장하는 것을 막고 앱이 화면의 날짜로 한 번 더 확인한다.
- 초안별 쓰기 간격은 최소 5초다. 계정별로 분당 120회까지만 받는다(`requestsPerMinute`, 넘으면 429 `rate_limited`). 서버 인스턴스마다 따로 세므로 실제 상한은 120 × 인스턴스 수(최대 10)다.
- 종료 표시는 오래된 기기가 다시 요청할 수 있는 기간보다 길게 보관해야 한다. 기간은 정하지 않았다.
- 완전히 오프라인일 때 입력한 시각은 서버가 확인할 수 없다. 하지만 허용 범위의 과거 날짜는 언제든 저장할 수 있으므로, 오래 오프라인이었다는 이유만으로 날짜가 거부되지는 않는다.

### 실패 처리

- 연결에 실패하면 `unavailable`이다. 서버에 저장됐는지 알 수 없으므로 **성공 화면을 보여주면 안 된다.** `getCommitStatus`로 확인하거나 같은 `mutationId`로 다시 저장해도 일기는 하나만 만들어진다.
- 다른 기기가 먼저 수정했거나 삭제했으면 `conflict` 또는 `not_found`를 돌려준다.
- 요청 중에 로그아웃하거나 계정을 바꾸면 늦게 온 결과를 버리고 `unauthorized`를 돌려준다. 이미 서버로 보낸 쓰기는 취소되지 않을 수 있다.
- 쓰기에 실패하면 월별 메모리 캐시를 모두 비운다.

### Rules만으로 막을 수 없는 것

- 사용자가 SDK를 직접 사용해 **자기 데이터의** 마음 개수를 실제와 다르게 만들 수 있다. 다른 사용자의 데이터에는 영향이 없다.
- Admin SDK는 Rules를 우회한다.

### 알려진 한계

- 에뮬레이터는 복합 색인이 없어도 쿼리를 실행한다. `firestore.indexes.json`의 색인이 충분한지는 실제 테스트 DB에서 확인해야 한다.
- 어댑터에 별도의 시간제한이 없다. 접속할 수 없는 포트로 읽기와 쓰기를 한 번씩 한 테스트는 전체 7~8초가 걸렸다. 화면에 연결할 때 실기기에서 대기 시간을 정해야 한다.
- 여러 기기의 동시 수정이 계속 겹치면 두 번째 시도도 거부되어 `unauthorized`가 나올 수 있다.

## 실제 연결 빌드 (`VITE_BACKEND=firebase`)

`src/main.tsx`는 이 값이 있을 때만 실제 로그인을 시작한다. 로그인과 계정 확인이 끝나기 전에는 개인 화면을 그리지 않고, 실패하면 '다시 시도' 화면만 보여준다. **`sessionStorage` 데모로 넘어가지 않는다.**

1. `User.createAnonymousKeyAuthCode()`(SDK 3.12.0 타입 선언에서 확인)로 일회용 코드를 받는다. 10초 안에 답이 없으면 실패로 처리한다.
2. `VITE_AUTH_EXCHANGE_URL`(함수 `tossAuth`)에 코드를 보내고 Firebase custom token을 받는다.
3. `signInWithCustomToken`. 메모리에만 두므로 앱을 켤 때마다 다시 로그인한다.
4. `connectBackend`: `GET /account`(가입 기록), 설정, 일기, 덧붙인 마음, 계정별 안내 기록을 읽는다. 에뮬레이터 테스트와 같은 코드다.

| 공개 웹 설정(`VITE_`) | 값 |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Web App 등록 후 콘솔에 나오는 값. `demo-` 프로젝트는 거부 |
| `VITE_AUTH_EXCHANGE_URL` | `tossAuth` 함수의 HTTPS 주소 |
| `VITE_DIARY_API_URL` | `diaryApi` 함수의 HTTPS 주소 |

하나라도 없거나 HTTPS가 아니면 시작하지 않는다(`backend_config`). 이 값들은 공개 설정이지만 저장소에 커밋하지 않고 빌드할 때 넣는다.

### 서버 함수 (`backend/functions/index.mjs`, 배포하지 않음 — 승인 필요)

| 함수 | 하는 일 | 비밀값 |
|---|---|---|
| `tossAuth` | 토스 코드 → mTLS 교환 → HMAC 사용자 ID → custom token | `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`, `AUTH_UID_PEPPER` |
| `diaryApi` | 초안, 일기 저장·삭제, 전체 삭제, 탈퇴(Auth 사용자 삭제 포함), 재가입, 서비스 안내 확인, 하루 경계 | 없음 |
| `dailyCleanup` | 매일 04:30 KST `sweepExpired`: 만료 휴지통과 마음, 끝나지 않은 탈퇴, 보존 기간이 지난 탈퇴 기록. 개수만 기록 | 없음. **Cloud Scheduler 작업 1개가 생김(승인 필요)** |

- 서울(`asia-northeast3`), Node 22, `firebase-functions` 7.4.0, `firebase-admin` 14.5.1. 함수 소스는 `backend/`이며 테스트와 마이그레이션은 올리지 않는다(`firebase.json`).
- 두 함수 모두 `ALLOWED_ORIGINS`(토스 WebView의 정확한 HTTPS 출처)만 허용한다. **실제 출처는 아직 확인하지 못했다.** 실기기에서 확인한 뒤 정한다.
- 시작에 실패하면 503만 돌려주고, 우리 설정 오류 코드(`auth_config_*`, `config_*`)만 기록한다. 인증서·키·본문이 들어갈 수 있는 메시지는 기록하지 않는다.
- 배포 명령(승인 후): `firebase deploy --only functions:dajeongrok --project <승인된 프로젝트>`
- custom token 발급에는 실행 서비스 계정의 `iam.serviceAccounts.signBlob` 권한(자기 자신에 대한 Service Account Token Creator)이 필요하다. 코드는 전용 계정 `dajeongrok-functions@`으로 실행하도록 지정했다(datastore.user, firebaseauth.admin, 자기 자신의 Token Creator, 비밀 3개 접근). 계정 생성과 역할 부여는 승인 요청서 `live-approval-request-2026-12-05.md`에 있다. **[승인 필요]**
- 요청 제한: `diaryApi`는 계정별 분당 120회, `tossAuth`는 인스턴스당 분당 300회(× 최대 5개 = 1,500회로 토스의 앱별 분당 3,000회보다 낮음). 둘 다 인스턴스 메모리에서 세는 단순한 방식이다.

## 실제 프로젝트 상태 (`dajeongrok-a5f49`, 2026-12-04)

| 항목 | 상태 | 확인 방법 |
|---|---|---|
| 결제 | 결제 계정 연결됨 (`billingEnabled: true`). 예산 알림은 읽을 수 없음 | Cloud Billing API 읽기 |
| Firestore API | 켜짐 (승인 후) | Service Usage |
| `(default)` DB | 서울 `asia-northeast3`, Native, Standard, 삭제 방지 ON, PITR OFF | DB 설정을 다시 읽어 확인 |
| Rules | 저장소의 `backend/firebase/firestore.rules`와 **완전히 같은 내용**이 배포됨 | 배포된 ruleset 원문과 비교 |
| 색인 | 복합 색인 2개(일기, 색인 문서), 색인 제외 12개 | `firestore:indexes`와 비교 |
| Web App | `dajeongrok` 1개 등록. 설정값은 Git에 없는 `.env.firebase.local`에만 저장 | `apps:list` |
| Firebase Authentication | **초기화되지 않음**(`CONFIGURATION_NOT_FOUND`). 이 상태에서는 custom token 로그인이 실패한다 | Identity Toolkit 설정 읽기 |
| Cloud Functions, Cloud Run, Cloud Build, Artifact Registry, Secret Manager, IAM Credentials API | 꺼짐. 켜지 않았다 | Service Usage |
| 실제 사용자 데이터 | 없음. 실제 DB에 테스트 데이터도 쓰지 않았다 | |

배포한 명령(이 두 구성만):

```bash
firebase firestore:databases:create "(default)" --location asia-northeast3 --edition standard --delete-protection ENABLED --point-in-time-recovery DISABLED --project dajeongrok-a5f49
firebase deploy --only firestore:rules,firestore:indexes --project dajeongrok-a5f49 --non-interactive
```

## 승인이 필요한 작업

아래 작업은 **하나씩 따로** 승인받는다. 한 단계를 승인했다고 다음 단계까지 승인한 것은 아니다.

| 순서 | 작업 | 되돌리기 | 승인 전에 확인할 것 |
|---|---|---|---|
| 1 | Firestore API 활성화 | 다시 끌 수 있음 | **완료 (2026-12-04)** |
| 2 | DB 생성. Standard·`asia-northeast3`(서울) | **리전은 바꿀 수 없음** | **완료 (2026-12-04)** |
| 3 | Rules 배포 | 이전 Rules를 다시 배포 | **완료 (2026-12-04)**. 이전에는 배포된 규칙이 없었음(기본 거부) |
| 4 | 색인과 색인 제외 설정 배포 | 다시 변경 가능, 재생성 시간 필요 | **완료 (2026-12-04)**. 이전 색인 없음 |
| 5 | Web App 등록 | 앱 삭제 가능 | **완료 (2026-12-04)**, `dajeongrok` |
| 6 | Authentication 설정 | 설정별로 다름 | custom token만 사용, 익명·이메일 로그인은 꺼 둠 |
| 7 | 인증 브리지 호스팅. Functions를 쓰면 Blaze 필요 | 요금제 변경 가능, **이미 발생한 요금은 남음** | 예산 알림(자동 차단 기능 아님), mTLS 지원, 비용 상한 대책 |
| 8 | 가상 계정 2개로 실제 DB 시험 | 시험 데이터 삭제 | 대상 계정과 삭제 절차. 실제 일기는 쓰지 않음 |

배포를 승인받은 뒤에도 `firebase deploy`를 단독으로 실행하지 않고 대상과 프로젝트를 지정한다.

```bash
firebase deploy --only firestore:rules --project dajeongrok-a5f49
```

## 사용자가 직접 준비할 것

비밀값은 채팅, GitHub, `VITE_` 환경변수에 넣지 않는다.

- 앱인토스 콘솔의 `dajeongrok` 앱 권한과 QR 테스트 환경
- 해당 미니앱의 mTLS 인증서와 개인키(사용자가 발급함). 등록 전 확인과 Secret Manager 절차는 [`toss-auth-mtls.md`](toss-auth-mtls.md)를 따른다
- 인증 브리지의 HTTPS 주소와 허용할 WebView 출처
- 사용자 ID를 만드는 32자 이상의 HMAC 비밀값과 백업·교체 절차
- custom token을 발급할 최소 권한의 서버 계정. 가능하면 JSON 키를 만들지 않음
- 운영자 정보, 약관, 개인정보처리방침, 탈퇴와 백업 파기 절차
