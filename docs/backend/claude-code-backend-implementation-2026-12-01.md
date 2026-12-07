# 다정록 실제 백엔드 연결 | Claude Code 단계별 구현 명세 v0.1

> **날짜 정책 최신화(2026-12-01):** `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`가 신규 날짜 범위/캘린더 작성 기본값의 정본. 오늘/어제 및 48시간 서버 예외 설계는 해당 사용자 결정으로 대체됨. 초기 기기+서버 초안 저장은 유지.


> 2026-12-01. **구현 지침 초안. 실제 서비스 DB 변경을 승인한 문서가 아님.**
> 읽기 순서: docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md → 이 문서 → docs/qa/backend-end-to-end-release-matrix-2026-12-01.md → docs/prompts/49_Claude_Code_Backend_Implementation_Gated_2026-12-01.md.
> 기존 PR #17(베이스: feat/full-audit-firebase-20261201), PR #18(베이스: #17, 브랜치 feat/draft-recovery-12h-expiry-20261201)의 종속성을 확인. 병합/강제 push/rebase하지 말 것. 기존 다크 디자인시스템·실제 사용자 글자로 만드는 그래픽 엔진 변경 금지.

## 0. 단계별 신뢰 경계

- 권한 정본: Toss의 **서버 검증을 거친 인증 코드 → 서버 mTLS 코드 교환 → HMAC 내부 UID → Firebase Custom Token → Firebase ID Token → Firestore Rules**.
- 사용자 일기 정본: users/{uid}/entries 문서. 기기 Storage, IndexedDB, sessionStorage, 메모리 캐시는 재생성/폐기 가능한 보조 데이터다.
- 전송 중/서버 오류에서 **저장 여부를 확인하지 못함**은 성공이 아니다. 재조회·idempotent retry 후에만 저장 완료 애니메이션.
- 개발자 임시 admin token, getAnonymousKey만으로 Firestore 읽기·쓰기 권한 부여 금지. UID를 클라이언트 요청 필드에서 소유자 권한의 근거로 사용 금지.
- Firestore 보안 규칙으로 소유자 단독 접근 검증. Admin SDK/복구 작업은 Rules를 우회하므로 서버의 인증·권한·삭제 원장 확인을 별도로 구현.
- Auth 정보와 account/content epoch가 바뀌면 이전 사용자 캐시, 진행 중 요청 결과, 화면 데이터, 도감 이미지, 로컬 초안을 분리/폐기. 위 사용자 세션에서 시작한 늦은 응답이 다른 사용자 화면에 반영되지 않도록 epoch 비교.

## 1. 출발점과 영향 파일

### 기존 구현
- src/screens/App.tsx: 전체 상태 loadState/saveState 동기 저장, 작성·수정·삭제·도감·꺼내보기 등 화면 로직. 일기 목록이 메모리 배열 기반.
- src/data/store.ts: sessionStorage 데모. 실제 로그인된 계정 데이터에 사용하면 안 됨. 가상 리뷰 픽스처는 유지.
- src/data/access/contract.ts: 공급자 중립 DiaryRepository 인터페이스; EntryRecord revision 및 reflection 계약.
- src/data/access/firestoreRepository.ts: 서버 읽기 + transaction 기반 어댑터. 아직 실제 App 화면에서 사용 안 함. timestamp는 클라이언트 공급; 날짜 Rules는 한국시간 미래 날짜 수준만 검증.
- src/data/access/cachedRepository.ts: 월 캐시. 로그인/앱 재진입/다른 기기 수정 시 stale 데이터에 주의.
- backend/firebase/firestore.rules, firestore.indexes.json, firebase.json: 로컬 에뮬레이터 검증 기준. 휴지통/작성 세션/탈퇴 지원 안 함.
- backend/auth/toss-anonymous-bridge.mjs, verified-user-id.mjs, src/data/access/tossSessionClient.ts: 인증 부품, 실제 mTLS와 custom-token issuer 통합 미완료.
- src/data/draftRecovery.ts, App.tsx(PR #18): 신규 초안 기기 저장 및 만료 팝업. **수정 초안 미지원**. 브라우저 프리뷰 localStorage를 실서비스 원문 복사에 사용하지 말 것.
- src/screens/WriterLayout.tsx, src/components/ui.tsx, src/styles/tokens.css, src/styles/components.css: 현재 작성 및 Dialog 컴포넌트. 기존 '작성을 그만할까요?' 팝업 그대로 유지.
- docs/spec/11_전체기록삭제_보호절차.md: '모든 칭찬일기 삭제'의 기존 다단계 확인/꺼내보기 해제 유지 정책. 화면/UX 정합성 보존.
- docs/spec/41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md: milestone/final 캐시 정책. 기록 본문/날짜 수정·삭제/복구 때 무효화. 그래픽 자체는 항상 실제 원문에서 유도.
- docs/backend/firebase-setup-and-approval-gates.md, docs/backend/auth-feasibility.md: 승인 순서/실제 QR·mTLS 검증 차단 사항.

### 개발 시작 전 수행
1. 현재 작업 브랜치/HEAD/열린 PR·다른 세션 변경 점검. 로컬 git status와 remote HEAD; 쌓인 PR 순서 기록.
2. npm install로 의존성 정합 확인, package-lock.json이 실제 없다면 재현 가능한 lockfile 생성 여부를 별도 검토. CI Node 24, Java 21, Emulator/Playwright 환경 고정.
3. baseline의 npm run check, npm run test:firebase, npm run test:e2e, npm run test:ait 비교. **변경 전 실패와 변경 후 실패를 분리**.
4. 실제 토스 사용자/미배포 계정/공개 테스트 데이터만 사용. 실제 사용자 일기 원문, 토스 인증서, 서버 키를 소스·CLI 출력·CI 아티팩트에 남기지 않는다.
5. 최신 정책 [확정]은 구현; [제안·승인 전]은 feature flag/code만 준비하고 비용·운영에 영향을 주는 원격 변경은 실행하지 않는다.

## 2. 인증/계정 생명주기

### 로그인 계약
1. 앱인토스 SDK 3.x User.createAnonymousKeyAuthCode() 객체에서 .code만 꺼내 브리지에 전달한다.
2. HTTPS 브리지는 허용된 WebView Origin·body 제한·유효 형식·CORS 검증. 서버만 해당 앱의 mTLS 인증서를 가진다. 코드 재사용/만료/교환 실패/HTTP 200+resultType FAIL을 모두 실패로 처리.
3. 서버가 Toss에서 검증된 subject로 앱 ID + 안전하게 백업한 비밀 pepper를 이용해 HMAC 내부 사용자 ID를 도출하고 Firebase custom token을 발급.
4. 브라우저는 signInWithCustomToken 후 ID token을 획득; Firebase Auth UID와 서버-side lifecycle/epoch가 모두 통과해야 private repository 생성.
5. 시작 시 토스 실제 사용자 세션을 재검증하기 전까지 **이전 Firebase 인증/캐시의 원문을 표시하지 않는다**. 캐시나 이전 기기 원문을 먼저 보여주고 그다음 새 토스 계정 확인하는 설계는 차단.
6. 토스 계정이 실제 두 기기에서 동시에 로그인 가능한지와 동일 계정/새 기기에서 내부 UID가 유지되는지는 QR 실기기로 확인. 구현은 동시 접속을 안전하게 처리하되 실사용 UI가 동시 접속을 강제하지 않는다.

### 계정 상태 / 소유자 변경
- 제안: 관리자 전용 userLifecycle {ownerUid, accountEpoch, contentEpoch, status:active|purging|withdrawn, deletionJobId, updatedAt} 별도 신뢰 영역. 실제 경로는 Rules/Admin 관리와 개인정보 최소화 검토 후 확정.
- accountEpoch는 재가입/탈퇴 생명주기를 구분; contentEpoch는 '모든 칭찬일기 삭제' 시 이전 기기 pending write와 draft 세션을 무효화.
- 인증된 A → B 전환 시: 먼저 전체 비공개 화면 가림 → A의 앱 메모리 캐시·그림 스냅샷·진행 중 작업 결과 폐기 → B 확인 후 B의 데이터 로드. local SDK Storage에서 원문 읽기는 UID/epoch 검증 후에만.
- 토스 연결 해제가 탈퇴와 같은 이벤트인지 공식 흐름 확인 전에는 데이터를 임의로 영구 삭제하지 않는다.
- 프라이버시 로그는 원문·토스 익명키/코드·비밀값을 저장하지 않는다. 서버 알림에는 사건 ID/카운트 등 최소 정보만 사용.

## 3. 자료 구조 제안: 기존 users/{uid}를 유지하면서 확장

다음은 설계 계약이며 현재 Firestore에 존재한다고 주장하면 안 된다.

| 경로 | 소유자/접근 | 필수 데이터 | 규칙 |
|---|---|---|---|
| users/{uid}/drafts/{draftKey} | 본인 Firebase Auth UID + account/contentEpoch 확인. 직접 write 제한 필요 시 인증 서버 API | 신규 1개(new-current), 수정 entryId별 1개(edit-{entryId}); startedAt/lastEditedAt, serverSavedAt/serverExpiresAt, body/title/referencePrompt, syncMutationId/version, sourceRevision?, serverSessionId | 초안 전용 비공개 원문. 서버 쓰기 속도 제한·12h 유효기간·TTL 별도. 정식 entries에 포함 금지. |
| users/{uid}/entries/{entryId} | 읽기: 본인 / 일반 쓰기: 검증된 repository | body,title,referencePrompt,entryDate,createdAt,updatedAt,revision, status(active|trashed),deletedAt?,purgeAt?,contentEpoch | entryDate 서버 검증. 임의 status·삭제시각 클라이언트 수정 금지. |
| users/{uid}/entryIndex/{entryId} | 본인 / entries와 동기 | entryDate,createdAt,updatedAt,revision,reflectionCount | **active 일기만 존재**. 본문·제목·질문 없음. |
| users/{uid}/reflections/{id} | 본인 | entryId,body,reflectionDate,createdAt,updatedAt,revision | 원본이 trashed이면 일반화면·열람 API에서 제외. 복원 시 다시 연결. |
| users/{uid}/preferences/current | 본인 | boundaryHour,reducedMotion,rediscoverUnlockedAt,postGoalCopyCounter,revision | 동일한 사용자의 기존 개방 이력은 전체 일기 삭제 후 유지. |
| users/{uid}/artworkSeen/{key} | 본인 | 기록한 월별 소개 이력 | 삭제·탈퇴 연동. |
| users/{uid}/ideas/{id} | 기존 정의 참고 | 이용자 직접 입력 제안 | 인증된 본인만, 로그 원문 금지. |
| 서버 전용 writingSessions/{draftId} 또는 user 내부 admin-only 위치 | 클라이언트 직접 접근 차단 | uid,entryId?,entryDate,startedAtServer,lastActiveAtServer,expiresAtServer,contentEpoch,mode,nonce | 날짜 앵커 및 소급 저장 허용 근거. 원문 저장 안 함. |
| 서버 전용 deletionJobs/{id} | 관리자 전용 | uid,scope,contentEpoch,checkpoint,status,requestedAt,finishedAt | 중단해도 재시작 가능. 성공 시각은 실제 원문 삭제 완료 기준. |
| 서버 전용 deletionLedger/{subject-or-key} | 관리자 전용 | 최소화된 계정/콘텐츠 세대, 삭제 cutoff, backup restore mask | 보유기한·개인정보 검토. 백업 복원에서 삭제 데이터 재등장 방지. |
| monthlySnapshots | 초기 구현 보류 | 기존 spec/41 계약 | 승인/보안 확인 전 민감 이미지 영구 저장 금지. |

### 단건 휴지통 상태 전이
- active → trashed: 서버가 deletedAt(KST가 아니라 절대 timestamp)과 purgeAt=deletedAt+7일 설정; entryIndex 해당 건 삭제; reflection은 연관성 유지하되 일기 접근 경로에서 숨김; 원문 revision 증가; 작품 sourceRevision 갱신. 원본은 users/{uid}/entries/{id}에 남음.
- trashed → active: 현재가 purgeAt 이전인지 서버 확인; 원래 entryDate/createdAt/body/reflections 유지, deletedAt/purgeAt 제거, revision 증가, index 재생성, 월별 작품 revision 갱신.
- trashed → purged: 서버 작업이 entry + 연결된 reflections를 제거하고 파생 캐시를 무효화. **TTL 단독으로 parent와 다른 컬렉션의 일괄 삭제·정합성을 보장하지 못함**. 백업에 남는 기간은 별도 정책.
- active와 trashed 구분은 UI와 서버 쿼리/Rules 모두에서 확인. 직접 SDK를 이용한 원본 우회 읽기가 정책과 충돌하지 않도록, client delete/restore 호출 경계를 정확히 설계.
- entryIndex에 status와 deletedAt을 단순 추가하고 쿼리에서 where status=active를 쓰는 방식도 가능하나, **본문 없는 활성 인덱스 유지**가 기존 꺼내보기/도감 설계와 더 잘 맞음.
- 기존 entries에 status가 없는 자료를 안전하게 active로 이관하는 로컬 데이터 마이그레이션/후속 운영 이관 설계 필요. 테스트 seed에서 신규/구형 양쪽 지원. 운영 DB가 없다면 실제 이관은 실행할 데이터 없음.

### 정합성과 인덱스
- create/update/delete/restore는 가능하면 트랜잭션으로 entry + entryIndex + 월별 revision을 함께 바꾼다.
- reflectionCount는 linked reflection 생성/수정/삭제와 함께 정확히 반영. 실제 보안 규칙이 cross-doc count를 보장 못하면 서버 검증 경로로 이동하거나 index를 검증 가능한 메타만 보관.
- status == trashed인 글은 listMonth, listArchivePage, listYearIndex, rediscover, search, home, artwork 입력, 일수 계산에서 제외. 휴지통만 별도 조회.
- Firestore 단일 필드/복합 인덱스는 실제 필요 쿼리로 검증(에뮬레이터는 누락된 composite index를 잡지 못할 수 있음). body/title/referencePrompt/reflections.body 단일 필드 색인 제외.
- 규칙에서 deletedAt이 과거/미래 값을 임의 지정하는 클라이언트 쓰기 허용하지 않음. 일반 사용자 writes와 관리 작업 구분.
- 관리자 복원 기능은 이전 백업 스냅샷을 무차별 덮어쓰기하지 않는 별도 보호된 서비스에서 실행.

## 4. DiaryRepository / 타입 계약 확장

기존 contract.ts 인터페이스를 폐기하지 않고, 확장 계약을 새 타입과 테스트로 만든다.

EntryRecord 추가: status(active|trashed), deletedAt?, purgeAt?; entryDate/createdAt/updatedAt/revision은 보존.
WritingDraft 추가:
- version(schema migration)
- draftId: 고유 UUID
- mode: new|edit
- entryId?: string (edit에서 필수)
- sourceRevision?: number (edit에서 필수)
- entryDate (선택한/원본 날짜)
- startedAt: number (최초 변경 시 보존)
- lastEditedAt: number (실제 사용자 변경 때 갱신)
- title, body, referencePrompt
- userScope, accountEpoch, contentEpoch (민감한 원본이 계정/삭제 세대 밖으로 유출되지 않도록)
- serverSessionId?, serverSessionExpiresAt? (날짜 유효성 증명은 서버가 담당)
- serverSavedAt?, serverExpiresAt?, serverVersion?, syncMutationId?: 서버 초안 이중 저장/재시도·동기화 경합 제어. 클라이언트 시각을 서버 인증의 근거로 사용하지 않는다.
- 임의 값으로 서버 UID/과거 일기 권한을 결정하지 않는다.

새 메서드 제안:
- getEntry(entryId): 서버 최신 단건, revision 포함
- listTrashPage(limit,cursor): 현재 사용자의 유효한 trashed 목록
- moveToTrash(entryId,expectedRevision): 원문·마음 보존, 접근 차단
- restoreFromTrash(entryId,expectedRevision): 원래 날짜 복원
- purgeFromTrash(entryId): 확정된 영구 삭제; 관리자 경유
- deleteAllEntries(requestKey,expectedCountOrEpoch): 재개 가능한 hard-delete
- beginWritingSession(entryDate,mode,entryId?): 서버 날짜 검증
- touchWritingSession(sessionId,latestClientEditReference): 메타데이터만 갱신
- createEntry(draft,writingSessionId)/updateEntry(expectedRevision)/deleteEntry 등 기존 API와 호환
- getDraft(draftKey): 인증된 본인의 **유효한** 서버 초안만 조회
- upsertDraftIfNewer(draftKey, mutationId, expectedVersion, snapshot): 서버 원문 초안 쓰기 제한·경합/만료/epoch 검증
- closeDraft(draftKey, mutationId, reason): 명시 취소/정식 저장 성공 뒤 서버 초안 종료; 지연 write 재등장 금지
- clearSession(): 계정 변경 시 캐시/진행 중 로드를 폐기

이 중 삭제·휴지통·세션 경계는 Firestore Rules가 단독으로 충분히 검증하지 못하면 로그인된 사용자 ID token을 검증하는 서버 API로 실행. Admin SDK는 반드시 서버 권한 검증 및 요청 스키마 검증을 다시 수행.

## 5. 기기 임시 초안 관리자

### 신규 작성과 수정 작성의 분리
- 새로운 글: account scope당 최대 1개. 작성 버튼에서만 검사/팝업.
- 기존 글 수정: account scope + entryId별 저장. 해당 일기의 '수정하기'에서만 검사/팝업.
- 동일 날짜 여러 일기가 있어도 날짜만으로 수정 초안을 검색하면 안 된다.
- 초안 상세 화면이 아닌 다른 화면에서는 미보관 '있음' 배지를 불필요하게 노출하지 않음.
- 초안 복원 시 sourceRevision을 재조회하고 server currentRevision과 비교. 다르면 복구할 수 있는 초안은 보존한 상태에서 최신 기록 확인 유도.
- 명시적으로 작성 그만하기 또는 서버 저장 완료 뒤 해당 키를 삭제하고, **최종 저장이 실패하면 초안을 보존**.
- 화면 이탈 시 clear하지 않는다. 입력 없는 새 글/수정 화면은 초안을 생성하지 않는다.
- 저장 대상이 서비스 전체 삭제/탈퇴로 더 이상 유효하지 않으면 UID와 contentEpoch 확인 후 자동 삭제.
- 만료면 복원 CTA 표시하지 않고 해당 키 삭제. 이때 다른 일기의 수정 초안을 건드리지 않는다.
- 아이디 전환 / 운영 앱 이벤트 / WebView 재설치 / 기기 시간 조작 / quota error / Async Storage race 전부 단독 테스트.

### 저장 스케줄
- 초기값: 변경 감지 → idle 800ms → 기기 스냅샷 write. 계속 변화할 때 최대 4초마다 최신 1개 스냅샷 flush. 입력 중 매 글자 SDK 호출 금지.
- 입력값 변화가 없다면 lastEditedAt 불변; 버튼 터치/화면 재접속/팝업 열람으로 갱신 금지.
- 페이지 숨김/종료 시 최선의 flush + Promise 직렬화. 저장/취소 뒤 늦은 write가 키를 부활시키지 않도록 generation과 write queue 사용.
- SDK Storage 작동을 보장하지 않는 브라우저 프리뷰는 test-only key로 테스트. 실제 고객 앱에서 브라우저 localStorage를 사용자 원문의 영구 보관으로 사용하지 않는다.
- Native Storage 계정 식별은 사용자 로그인 검증 후에만 접근. SDK getAnonymousKey는 로컬 namespace를 구분하는 데만 사용 가능, 서버 권한 증명으로 사용 금지.
- 보관 완료 여부를 사용자에게 확정적으로 표시할 기능은 저장 성공 ACK 검증 후에만. 12시간은 '일반적으로 복원 가능 기간'이지 앱 삭제/기기 분실에 대한 복구 보장이 아님.

### 신규·수정 초안의 서버 이중 저장 [구현 범위 확정; 운영 비용/개인정보 별도 승인]

- 최신 정책은 **docs/spec/45_Dual_Device_Server_Draft_Sync_2026-12-01.md**와 **docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md**를 우선. PR #18은 아직 **기기 저장 신규 초안만** 구현한 상태이고 신규·수정 서버 저장은 아직 없다.
- Auth가 증명된 동일 UID에 대해서만 `users/{uid}/drafts/{draftKey}` 읽기/쓰기 허용. 신규는 `new-current`, 수정은 `edit-{entryId}`. 각 키는 sourceRevision/ownerEpoch/contentEpoch를 가진다.
- 기기 스냅샷은 idle 800ms, 지속 입력 max 4초. 서버는 **첫 입력 후 짧은 idle 때 첫 저장(권장 2~3초)**, 이후 변경이 있을 때만 **약 20~30초 쓰기 제한**. 서버 오류/통신 끊김에서 입력을 멈추거나 작성 완료 상태로 위장하지 않는다.
- 서버로 보내는 초안의 원문은 정식 `entries`가 아니며 달력·도감·작품·인정 일수에 반영되지 않는다. 임시 초안의 원문 필드는 단일 필드 인덱스에서 제외하고 분석/에러 로그로 전송 금지.
- `startedAt`과 `entryDate` 최초 선택은 변경 없이 보존, `lastEditedAt`은 **실제 입력 변경** 때만 갱신. 서버는 독립 `serverSavedAt/serverExpiresAt`과 사용자가 인증된 writingSession을 가지고 불법 소급 저장/만료 조작을 막는다. 서버 네트워크 재시도, 복원, 팝업 열람은 만료 시간을 연장하지 않는다.
- 복원 트리거는 신규 작성 CTA 또는 **동일 entryId의 수정 CTA**로 엄격하게 제한. 인증 이전에 로컬 원문을 화면에 노출하지 않는다. 기기와 서버가 다르게 진전된 경우 가장 최근 서버 스냅샷으로 로컬의 추가 입력을 무조건 덮어쓰지 않는다.
- `syncMutationId`·serverVersion·콘텐츠 세대로 느리게 도착한 낡은 쓰기, 취소 후 부활, 계정 전환·전체 삭제·탈퇴 후 재등장을 막는다. 정식 글 저장 ACK 뒤에는 해당 신규/수정 초안만 종료하고, 서버 동기화 지연 상태는 안전하게 복구할 수 있어야 한다.
- 실제 종료 때 실패 가능한 last-second server flush를 보장하지 않는다. 기기 변경 복원은 **마지막으로 서버에 성공적으로 동기화된 내용**까지 가능하다.
- 유효 12시간 이후엔 서버의 원문 반환·복원 허용을 차단. Firestore TTL은 지연될 수 있고 백업에는 과거 초안이 남을 수 있으므로 개인정보·보관·백업 복원 규칙에 포함.
- G4의 초안 CRUD/이중저장과 G2의 Rules/인덱스/날짜 세션 검증은 같은 보안 리뷰에 묶는다. 실제 서버 원문 저장 활성화는 사용자 승인 이전에 하지 않는다.

## 6. 작성 날짜 앵커와 12시간 서버 유예

### 기본 보장
- 이미 서버에 저장된 일기의 edit는 원래 entryDate 유지(새 날짜 검증 불필요), revision으로 충돌 감지.
- 새 일기의 선택 날짜는 세션 시작 또는 날짜 선택 시 서버가 실제 today/yesterday를 검증하고 **서버 증명된 writingSession**과 묶는다.
- 12시간 내 유효 초안은 날짜 경계가 지났다는 이유만으로 거절하지 않는다.
- 서버 시각, uid, epoch, 서비스 날짜 설정과 글 id를 함께 검증. 사용자가 보낸 startedAt/lastEditedAt만으로 임의 과거 날짜 쓰기 허용 금지.

### 구현 권장 순서
1. POST /writing-sessions/start: Firebase ID token 검증. body에는 proposedEntryDate/mode/entryId만; 서버는 entryDate 유효성 확인, 서버 timestamp와 세션 id, nonce 및 epoch 기록. 비밀번호/원문 전달 금지.
2. POST /writing-sessions/touch 또는 인증된 draft upsert: owner·epoch·draftSession의 **실제 변경분**을 빈도 제한하여 서버 수락 시각을 갱신. 이중 저장 승인 시 서버 `drafts`에 body/title/referencePrompt 원문도 함께 저장한다. 앱 분석/진단 로깅에는 원문을 쓰지 않는다. 서버 초안 동기화가 날짜 세션 검증 자체를 대체하지 않음.
3. POST /entries/create: source의 writingSession 유효성·원래 날짜·epoch 검사, entryId idempotency 검사, Firestore transaction으로 원문+index 저장, 서버 ACK를 반환.
4. 복원 시 expired 초안(12h)을 UI에서 거부. 저장 직전 서버 유예 규칙도 검사하고, 실패 시 본문을 지우지 않음.
5. 서버 또는 연결이 일시적으로 죽어 touch가 누락되면 **기기 마지막 수정 시각을 신뢰하는 보안 구멍을 만들지 않는다**. 오프라인 유예 최대치를 별도 승인받은 bounded exception으로 처리하거나, 사용자에게 안전하게 날짜 선택 재확인을 요청. UX에서 몰래 다른 날짜로 바꾸지 않는다.
6. 사용자가 원래 합법적인 날짜를 선택했고 정상 온라인 재진입했다면 저장 가능해야 한다. 새 달 복원 시 이전 달의 monthIndex, graphics sourceRevision, snap cache invalidate를 포함.
7. 사용자가 화면을 열자마자 내용을 입력할 수 있지만 서버 앵커가 아직 없으면, 인증/연결 상태에 따라 저장 전 앵커 발급과 원래 날짜 검증이 실패할 수 있음. **이 미해결 제품 리스크는 실기기 검증·오프라인 정책 승인 전까지 출시 차단**.

### 구현 전 확인할 것
- 날짜 경계 default 00:00 유지. 03:00 변경은 별도 제품 결정.
- 연결 없는 상태에서 사용자에게 기록 시작을 허용할지, 허용한다면 날짜 소급 보장 문구를 어떻게 제한할지.
- server timestamp를 사용하되 entryDate와 createdAt/updateAt은 서로 다른 목적을 가진다.
- 쓰기 API의 requestId/draftId/entryId를 idempotency key로 쓰고 재시도에서 중복 기록을 만들지 않는다.
- 날짜 세션 원문이 없는 metadata write도 과도한 요금/요청을 만들 수 있으므로 실제 타이핑 패턴으로 요금·throttle 측정.

## 7. 앱 UI에 실제 Repository 연결

### 기능별 요구
- 앱 시작: auth/bootstrap → accountEpoch check → repository readiness → 가상 데이터가 아닌 사용자 상태 서버 읽기. 로그인 확인 전 홈 원문 노출 금지.
- 홈/달력/작품: listMonth가 원본. 같은 월 2개 화면에서는 월 캐시 공유. 앱 재활성화 시 서버 stale 여부 확인/캐시 무효화; 서버에서 가져오지 못했다면 '빈 기록'으로 오인하지 않음.
- 저장·수정: saving/confirmed/uncertain/unavailable/conflict 상태 분리. 성공 ACK 뒤에만 저장 완료 화면/작품 모션. 중복 터치 방지.
- 꺼내보기: 활성 entryIndex 중에서 대상 1건 선택 → 실제 원문 조회. deletedAt 기록/휴지통 복원 대상은 제외.
- 도감: 연도별 날짜 색인과 월별 한정 조회. 같은 월 추가 글·수정·삭제·복원 후 원본 글리프와 캐시 갱신.
- 전체 기록 목록: 서버 cursor pagination 20~30건. 현재 Array 전체를 소비하는 archive 검색은 모든 과거를 내려받았다는 보장을 하기 전 '전체 검색 결과'라고 말하지 않는다.
- 마음: 원본 1:N. original trashed -> UI에서 접근 차단, restore -> 기존 마음 보존.
- 휴지통: 설정 > 기록 관리 > 최근 삭제한 기록. 원래 날짜, 남은 기간(7일 이내), 복원/영구삭제 동작. 만료/복원 경합 처리. 삭제 날짜는 서버 timestamp.
- 모든 기록 삭제: 기존 S-02 다단계 UI 유지. 요청 시작 후 account contentEpoch increment, 모든 활성/휴지통/마음/초안/파생 캐시 접근 차단 및 purge job. 완료 ACK 전 성공 표시 금지.
- 탈퇴: 계정 권한을 즉시 차단한 뒤 server-side resumable purge. 설정/해제 이력/캐시/로컬 Storage namespace 정리, 삭제 원장으로 백업 복구 재유입 차단.

### 앱 상태/오류
- Loading != empty, unavailable != zero entries.
- Offline 상태에서 정식 저장 버튼을 누르면 서버 ACK 없이는 성공 화면으로 이동 금지. 로컬 초안 보호는 계속.
- 응답 소실 시 같은 entryId/requestId로 서버 조회 후 성공/미성공 판단; 오염된 캐시는 폐기.
- Auth 실패 시 잘못된 계정의 지난 앱 내용이 **1프레임이라도 보이지 않도록** UI skeleton/locked 상태 유지.
- Back/취소/팝업 컴포넌트는 src/components/ui.tsx의 디자인시스템 사용. 브라우저 기본 alert/confirm, raw form status, 개발자 상태 코드 노출 금지.
- 320/390/430px, 200% font, 안드로이드/아이폰 화면의 safe-area·접근성·native back 동작 검수.

## 8. 삭제 작업/백업·복구 운영 설계

### 단건 삭제/휴지통
1. moveToTrash: owner/expectedRevision/active 확인. DB transaction이 entry 상태와 활성 index와 월 sourceRevision을 함께 갱신.
2. 사용자에게 복원 가능 만료시각은 server-deletedAt+7일 기준으로 표시. 만료 경계에서 선택했을 때 서버 최종 판정.
3. 7일 경과한 휴지통 entry와 연관 마음은 **별도 서버 작업으로 순차 삭제**, 오류 시 checkpoint로 이어서 처리.
4. Firestore TTL의 즉시성이나 부모 문서 cascade를 믿지 않는다. expired 항목이 서버에 남아 있어도 조회/복원에서는 만료로 처리.
5. 복원은 atomically 활성 상태 + index 재생성 + 월 index 갱신. 정상 복원 시 원래 entryDate, createdAt, 최초 원문과 마음 보존.

### 모든 기록 삭제
1. 기존 3단계 의도 확인, 서버에서 current count/epoch 재검증.
2. 로그인된 본인의 요청임을 증명한 후 status=purging 및 contentEpoch 증가. 모든 이전 쓰기 세션·초안·캐시·백업 가져오기 요청 거부.
3. 삭제 worker는 활성 entries/trashed entries/reflections/ideas 중 **'모든 칭찬일기 삭제' 정의에 포함된 데이터만** 제거; settings 및 rediscoverUnlockedAt은 유지. ideas 포함 여부는 사용자 직접 작성 제안의 삭제 범위 해석을 확인(전체 일기와 무관한 제안이라면 유지).
4. 500개 넘는 문서를 한 작업에서 무리하게 지우지 않고 chunk/checkpoint/idempotent retry, 실제 도중 종료 후 resume. 실패 시 부분 성공을 완료로 표시하지 않는다.
5. 두 기기에서 동시에 delete/create가 들어와도 늦은 create가 삭제 이후 살아남지 못하도록 epoch 검사. deletion job completed 후에서만 '전체 기록 삭제 완료' 표시.
6. 삭제 원장은 user contentEpoch 기준 복원 차단; 백업에 포함된 전 세대 문서가 재유입되지 않게 한다.

### 회원 탈퇴
1. 탈퇴 전 영향 고지/본인 세션 재검증. 즉시 모든 개인 데이터 접근 차단.
2. server-only lifecycle change; users/{uid} 전체 하위 데이터 + auth linkage + drafts + snapshots + prefs + rediscover unlock 정리.
3. Firestore 상위 사용자 문서만 삭제해도 하위 컬렉션은 자동 삭제되지 않으므로 **재귀 삭제 및 검증** 필요.
4. 다른 기기에서 재진입 시 차단. 작업 실패 시 재개. 재가입은 새 accountEpoch와 빈 데이터로 시작; 백업 복원 시 탈퇴 이전 기록 제외.
5. 법적 보존 자료가 있다면 실제 근거/기간/별도 접근 제어를 문서화하고 출시 전에 개인정보처리방침과 일치시킨다.
6. 앱인토스 API에서 연결 해제/계정 삭제 콜백 의미를 실기기 및 공식 안내로 확인. '연결 해제'를 확인 없이 '자발적 탈퇴'로 번역하지 않는다.

### 운영 백업/복구 [비용 승인 전]
- Firestore 관리형 백업: 일별 보존 7일, 주별 보존 4주를 **견적용 권장 구성**으로 문서화만. PITR(최대 7일)은 요금과 적용 리전을 확인한 후 별도 승인.
- 백업 데이터는 주어진 시각의 전체 스냅샷이고 source DB와 동일한 리전에 존재. TTL 정책 자체는 백업에 보존되지 않을 수 있으므로 복원 시 Rules/인덱스/TTL 정책/관리 작업을 재검증.
- 사고 복구: (a) 운영 DB에서 writes 제한·incident 기록, (b) 복원할 백업/PITR 구간 선정, (c) **새 DB로 복원**, (d) 소유자별 문서 수·hash/revision 검증, (e) 그 이후의 신규 정상 쓰기 및 단건/전체 삭제/탈퇴 원장 비교, (f) 승인된 대상만 선택적 복구, (g) 사용자별 그래픽·인덱스 정합 재계산, (h) 검증 후 접근 개방.
- 작업 로그는 사용자 ID 최소 식별자, 사건 코드, 문서 수와 상태만 남김. body/title/reflections 원문을 빌드/로그/채팅에 출력 금지.
- 백업이 존재하는 동안 일부 과거 삭제 정보가 복구용 사본에 남을 수 있음을 안내. 장기 삭제 원장·복구 제외 마스크는 같은 위험을 가진 DB 스냅샷에만 의존하지 않도록 독립 보호.
- 백업 실패 알림, 권한 분리, 비용 상한/모니터, 출시 전 restore drill(정상 데이터 변경분/삭제 계정 reappearance 여부 검증), 분기 점검 필요.

공식 참고:
- https://firebase.google.com/docs/firestore/backups
- https://firebase.google.com/docs/firestore/disaster-recovery
- https://firebase.google.com/docs/firestore/pitr
- https://firebase.google.com/docs/firestore/ttl

## 9. 후속 기기 완료기록 사본 [검증 필요; 기본 OFF]

사용자는 여러 이용자의 원문이 서버 장애로 손실될 때 기기에 보조 사본이 있기를 희망한다. 목적은 데이터 유실 대비이며, 현재 PR #18의 **12시간 미완성 초안 저장**과 다른 기능이다.

- 1차: 서버 정본 + 메모리 캐시 + **기기 신규/수정 초안과 인증된 서버 초안 동기화**(최종 승인·기기/비용 검증 전). 이 단계에서 완료 기록 상시 기기 복사를 하지 않는다.
- **[확정 순서] 백엔드 전체 플로우가 실제로 잘 작동한다는 검수를 끝낸 다음에만** 2차 로컬 프로토타입 착수 여부를 다시 결정. 본인 uid+accountEpoch+contentEpoch에 묶인 버전 있는 읽기 전용 entry snapshot, 암호화 및 키 수명·OS 저장소 보안 요구사항 확인.
- 서버가 살아 있을 때는 최신 수정/삭제가 우선. 기기 사본으로 관리자 백업 복구가 실패한 데이터를 복구하려면 **승인된 사용자 복구 경로**로만 업로드. '기기에서 자동 재업로드' 금지.
- 계정 전환·전면 삭제·탈퇴 후 반드시 삭제하고, 오프라인 기기에 남은 오래된 사본이 재연결 시 서버/인증을 건너뛰어 노출되지 않도록 인증 전 가림.
- quota, 원문 데이터 보안, OS 앱 삭제, WebView 업데이트, 사용자별 로그아웃을 실기기에서 검증하기 전 feature flag를 켜지 않는다. 클라이언트에 민감한 원문 영구 복사만 추가하면서 '백업 완성'이라고 주장 금지.
- 검증 결과에 따라 이 기능 자체를 배포 보류하고 사용자 PDF 수동 내보내기(후속) + 운영 백업을 우선할 수 있음.

## 10. Claude Code 구현 PR 분리 계획 (순서 중요)

| 단계 | 작업 | 최소 검사 / 완료 조건 | 운영 변경 |
|---|---|---|---|
| G0 | 브랜치/정책 정합성·기본 검사·feature flag·데이터 계약 정리 | existing CI PASS, immutable user decisions documented | 금지 |
| G1 | 토스 SDK code→브리지 mTLS→Custom Token 통합, 두 사용자 테스트 | 위조 ID/expired code/Origin/claim/UID 테스트 | 실제 인증 연결은 별도 승인 |
| G2 | Firestore adapter 계약 확장, entry status/trash/date anchor/security rules | Auth+Firestore emulators, A/B 격리, date/epoch bypass 거부 | 실 DB 배포는 별도 승인 |
| G3 | 앱 sessionStorage→authenticated Repository 이동 + loading/error/cache/session guard | 앱 A/B 계정 전환, 동일 월 렌더, 저장 실패, old-cache race  | 실 사용자 데이터 금지 |
| G4 | 신규/수정 초안 각각 기기 + 인증된 서버 drafts 이중 저장, 해당 CTA 복원, 12시간, KST expiry, date session | 로컬/서버 쓰기율, A/B 권한, 다른 기기 복원, 저장/취소 후 지연 write, 동일 날짜 다중 일기 E2E, SDK mock + QR | 운영 DB 원문 저장·SDK QR 검증 별도 승인 |
| G5 | 단건 휴지통 + 복원 + 7일 purge + 그래픽 무효화 | 날짜·마음·일수·캐시·expired 경쟁 테스트 | 운영 TTL/Job 별도 승인 |
| G6 | 전체 기록 삭제 + 탈퇴 + contentEpoch + deletionLedger + 백업 복원 방어 | 중단/재개, 1000+ docs, A/B, 사본 재유입 차단 | 실제 삭제 **절대 승인 전 금지** |
| G7 | 관리형 백업/PITR 견적, 새 DB 복원 리허설, 모니터, 약관 초안 수정 | 실제 backup schedule/restore 테스트, 부하/비용 보고 | 비용/백업/권한 승인 후 |
| G8 | iOS/Android QR, 실제 네트워크 장애, 320/390/430 + 보조기술, release checklist | 전 여정 PASS, 에러 예외 0, 운영 권한·약관 준비 | 별도 출시 승인 |

- PR 단위마다 **문서+코드+테스트**를 묶되, 다른 화면 개발 변경을 덮어쓰지 말 것.
- 이전 단계 PR이 draft면 적절한 base 브랜치에 stacked PR을 생성하되 'main에 모두 들어감'이라고 주장 금지.
- G1/G2의 실제 Firebase 변경 단계는 docs/backend/firebase-setup-and-approval-gates.md의 API/리전/Rules/Index/웹앱/인증/브리지/가상계정 8개 승인 단계를 그대로 준수.
- 초안/휴지통/삭제 UI의 사용자 문구는 기존 공통 Dialog/Toast/작문 규칙을 사용. PR #18의 기존 나가기 모달을 바꾸면 실패.
- G7에서 런타임 운영 도구가 비활성화거나 실제 인프라 접근 불가라면 절대 성공으로 간주하지 않고 **BLOCKED**, 준비 코드/모의 복구만 제출.

## 11. 시작/중단 조건

- 코드 PR 준비를 시작해도 되는 것: G0 문서/타입, 로컬 앱 플로우, Emulator 보안 규칙, 테스트, 안전한 가짜 데이터.
- 사전 사용자 승인 없이는 안 되는 것: 운영 Firestore 리전/DB 생성, 비용 발생하는 Functions/스케줄/PITR, 실제 Toss mTLS 비밀값 설정, 운영 Rules 배포, 개인 원문 마이그레이션, 운영 데이터 삭제/재생성, GitHub main 병합, 서비스 공개.
- 신규 계정에게 과거 데이터가 보이는 현상, 삭제한 일기가 백업으로 되살아나는 현상, 서버 저장 성공을 확인 못한 상태의 완료 화면, 개인정보 로그 유출은 **출시 차단 P0**.
- 프론트가 서버의 시각·신원·소유자·삭제 세대 검사 없이 오래된 날짜 일기를 쓰게 되는 경로는 **출시 차단 P0**.
- 브라우저 자동검사와 Firebase Emulator 성공은 실제 Apps-in-Toss QR/비용/운영 안전을 의미하지 않는다. 결과마다 PASS / FAIL / BLOCKED / NOT_RUN 구분.

## 12. 사용자에게 전달할 한국어 진행 보고 형식

각 PR 또는 Gate 종료 보고에는 다음이 포함되어야 한다.

- 현재 branch / exact commit SHA / PR URL / target base / 변경 파일
- 이번에 적용한 [확정] 정책과 남겨둔 [미승인] 항목을 따로
- Node 버전, npm 명령, 브라우저 테스트 수/통과 수, Firestore emulator, Rules 보안 테스트 수
- 실제 Toss/Firestore 실기기/운영 연결은 각각 PASS/FAIL/BLOCKED
- 데이터 손실·비밀값/비용/리전/삭제와 관련된 리스크, 회귀 여부
- 실제 환경에 수행하지 않은 작업을 명확히 ('DB 변경 없음', 'main 병합 없음', '배포 없음')
