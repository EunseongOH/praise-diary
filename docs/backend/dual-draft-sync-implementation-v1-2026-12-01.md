# 다정록 신규·수정 초안: 기기 + 서버 이중 저장 상세 구현 명세 v1.0

> **후속 확정(월별 그래픽):** `docs/spec/47_Past_Month_Diary_Artwork_Freeze_2026-12-01.md` 우선. 이미 마감한 월의 일기는 추가할 수 있으나 **기록만 남고 작품·도감 작품에는 반영되지 않음**. 초기 구현 명세의 '과거 달의 그래픽·일수 재계산'은 폐기된 정책. 마감 시점과 마감 후 수정·삭제는 `docs/spec/48_Artwork_Close_by_Day_Boundary_and_Edit_Correction_2026-12-02.md`이 우선한다.

> **새 날짜 구현 계약은 `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`를 우선:** 신규 작성의 오늘/어제 제한과 48시간 이전날짜 허용 상한 폐기. 서버가 확인한 가입월 1일~KST 오늘 사이 자유 날짜 선택, 신규 작성/캘린더 홈 UX 적용. 초안 12시간 정책은 유지. Claude Code 전용 작업 지시는 `docs/prompts/51_Claude_Code_Entry_Date_Window_Calendar_Write_2026-12-01.md`.


작성: 2026-12-01. **이 문서는 Claude Code 실행 계약이며 구현 완료 또는 운영 Firebase 배포 승인이 아니다.**

기준: PR #17(에뮬레이터 인증/일기 Repository), PR #18(신규 초안 기기 저장), PR #19(정책·QA 문서). 현재 HEAD/기준 브랜치는 Claude Code가 실행 시 재검증한다.
우선순위: 사용자 확정 정책 → `docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md` → `docs/spec/45_Dual_Device_Server_Draft_Sync_2026-12-01.md` → 이 구현 권장안 → 오래된 설계안.

## 1. 제품 정책 [확정]

- 새 일기·기존 일기 **수정 중 초안은 기기와 서버 양쪽에 저장**하도록 구현한다. 모두 마지막 실제 입력 변경 시각부터 12시간 복원 대상이다.
- 신규 초안은 **새 일기 작성 CTA**에서만 복원 안내. 수정 초안은 **그 일기의 `entryId`에 해당하는 '수정하기' CTA**에서만 안내. 다른 일기(같은 날짜의 다른 글 포함), 홈/도감/달력/앱 첫 진입에서는 안내 없음.
- 팝업은 한국시간 정확한 절대 만료 시각을 표시한다. 팝업 열람/복원/앱 재진입/서버 재시도는 12시간을 연장하지 않는다.
- 기존 '작성을 그만할까요? 아직 저장하지 않은 내용이 사라질 수 있어요.' 문구와 계속 작성/작성 그만하기 플로우 유지. 명시적 그만하기는 해당 초안만 폐기; 예기치 못한 이탈은 보관.
- 작성 화면에서 최초 선택한 `entryDate` 보존; 날짜 경계를 넘어 유효 초안을 복원한 경우 서버에서도 기존 날짜 귀속을 허용하도록 **서버 검증 작성 세션**을 설계한다. 수정 원본 `entryDate`는 항상 유지.
- 서버 draft snapshot은 **정식 일기가 아니다**. 서버에 draft가 성공적으로 기록돼도 저장 완료 화면/눈꽃 성장/인정 일수/꺼내보기 후보로 취급하지 않는다.
- 정식 일기는 **최신 현재 입력 본문을 서버에 commit**하고 ACK 받은 후에만 저장 성공·그래픽 모션. server autosave 마지막 ACK보다 현재 본문이 새로울 수 있음을 반영.
- **작성 완료한 모든 일기의 기기 내 전체 사본은 초기 백엔드 전체 플로우 정상 검수 이후** 따로 진행. 이번 작업에 포함하지 않는다.

## 2. 실제 소스의 시작 상태

| 파일 | 현재 | 구현할 변경 |
|---|---|---|
| `src/data/draftRecovery.ts` | 신규 초안 1개, `lastEditedAt`, Toss native Storage 또는 브라우저 preview localStorage, idle 800ms/max4s | `LocalDraftV2` 신규/수정 별도 key, startedAt, sourceRevision, session/draft ID, accountEpoch, tombstone 및 계정 스코프 |
| `src/screens/App.tsx` | 신규 작성만 복원 팝업; `startWrite(edit?)`, `saveEntry`, `confirmLeave`, 신규 autosaver | 신규/수정 CTA별 조회, local+remote reconciliation, 서버 저장 상태, 취소/정식 저장 종결, 서버 재조회 |
| `src/screens/WriterLayout.tsx` | 기존 입력 컴포넌트 | 모든 사용자 콘텐츠 변경 이벤트 수집, 기존 UI·질문 유형 비노출 원칙 유지 |
| `src/components/ui.tsx` | 공통 Dialog·Toast | 기존 경고 보존, 수정 초안 복원 카피와 focus/접근성 검사 |
| `src/data/access/contract.ts` | DiaryRepository, revision | 공급자 중립 `DraftSyncGateway` 계약 추가; 기존 인터페이스 회귀 금지 |
| `src/data/access/firestoreRepository.ts` | transaction 기반 원본 저장, 화면 미연결 | 서버 날짜/원본 revision 및 draft 종료와 commit 정합성 |
| `src/data/access/cachedRepository.ts` | 월별 캐시 | 인증 확인 후 로드, 계정 변경 시 clear, 저장 ACK 뒤 월별 무효화 |
| `backend/firebase/firestore.rules` | 현재 drafts 없음, 실제 배포 안 됨 | API-only write deny 또는 강한 verified rules; UID·epoch·만료·취소 뒤 late-write 방어 |
| `backend/auth/**` | Toss bridge / Firebase 연결 기초 | 인증 검증된 UID를 Draft API에 연결; 실운영 mTLS 키 소스/로그 금지 |
| `tests/e2e/draft-recovery.spec.ts` | 신규 로컬 기기 초안 중심 | 수정 초안, 서버 동기화, 2기기, 날짜, race 검증 추가 |

`sessionStorage` 데모의 가상 리뷰는 계속 분리해서 유지한다. 실제 토스 인증 및 Firebase 연결이 끝났다고 보고하지 않는다. PR #18 `WritingDraft` v1을 읽던 기존 사용자의 테스트 초안을 무조건 날리지 않고 안전한 v1→v2 migration 또는 명시적인 호환 정책을 만든다.

## 3. 비동기 저장 스케줄 [구현 권장 기본값]

| 채널 | 첫 저장 | 연속 입력 | 실패 시 |
|---|---|---|---|
| 화면 메모리 | 입력 즉시 | 매 변경 반영 | 입력 유지 |
| 기기 Storage | 마지막 입력 후 **800ms idle** | 계속 입력하면 **최대 4초 정도 간격** 최신 스냅샷 | UI 입력 유지, 가능할 때 재시도 |
| 서버 초안 | 최초 실제 내용 변경 후 **2.5초 idle**(권장 2~3초) | 변경이 있는 동안 **마지막 성공 write로부터 약 25초 간격**(20~30초 범위)으로 최신 1개 | 비동기 backoff, 기기 초안은 그대로 |
| 정식 일기 저장 | 사용자가 '저장' 버튼 누른 즉시 요청 | debounce와 무관하게 **최신 본문 전체** 포함 | 서버 ACK 전 저장 완료 금지 |

- 변경이 없으면 주기적 서버 재전송/만료 연장 금지. API 빈도 제한과 쓰기 비용을 QA 측정.
- 서버가 offline이면 미동기화 최신 스냅샷 한 개로 coalescing(큐에 모든 타이핑 문장을 누적하지 않음); backoff 예: 2, 5, 15, 30초 상한. 재전송은 동일 `mutationId` 유지.
- visibilitychange/pagehide에서 local flush 우선·server flush 최선의 노력. 앱 강제 종료 직전 마지막 서버 ACK까지 보장 불가.
- 사용자 저장/취소 이후 늦은 autosave response/write가 이전 초안을 부활시키지 못하도록 `generation`+`draftId`+`serverVersion`+`server session closed` 일관 적용.
- 파일과 함수 이름은 실제 기존 코드 확인 후 확정하되 writer 메모리 상태·device adapter·remote gateway·sync coordinator를 분리해 단위 테스트 가능하게 설계한다.

## 4. 타입, 키, Firestore 제안 스키마

```ts
type DraftMode = 'new' | 'edit';
type DraftSlot = 'new-current' | `edit-${string}`;
type LocalDraftV2 = {
  schemaVersion: 2;
  draftId: string; // UUID, 새 작성 세션마다 새로 발급
  mode: DraftMode;
  entryId?: string; // 수정인 경우만 필수
  baseRevision?: number; // 수정 원본 revision
  entryDate: string; // YYYY-MM-DD, 처음 선택한 날짜
  startedAtClient: number; // 시작 시 고정, 인증 근거는 아님
  lastEditedAtClient: number; // 실제 입력 변경 시에만 갱신
  clientChangeSeq: number;
  lastAckedChangeSeq: number;
  serverVersion?: number;
  writingSessionId?: string;
  ownerEpoch: number;
  contentEpoch: number;
  title: string;
  body: string;
  referencePrompt?: string;
  localStatus: 'active' | 'close-pending';
};
type ServerDraft = {
  schemaVersion: 2;
  draftId: string;
  slotKey: DraftSlot;
  mode: DraftMode;
  entryId?: string;
  baseRevision?: number;
  entryDate: string;
  writingSessionId: string;
  serverStartedAt: Timestamp;
  serverAcceptedEditAt: Timestamp;
  serverSavedAt: Timestamp;
  expiresAt: Timestamp; // TTL field + 서버 읽기/쓰기에서 명시적 검증
  serverVersion: number;
  lastMutationId: string;
  ownerEpoch: number;
  contentEpoch: number;
  status: 'active' | 'closed' | 'committed';
  title?: string;
  body?: string;
  referencePrompt?: string;
};
```

- 문서 제안: `users/{uid}/drafts/new-current` 또는 `users/{uid}/drafts/edit-{entryId}`. UID는 **인증 완료한 Firebase UID에서 도출**, 클라이언트가 권한 근거로 보내는 UID는 무시.
- 신규 1개/계정, 수정은 **일기 ID별 1개/계정**. 같은 날짜 2개 기록의 초안은 별개. 기존 초안 폐기 후 같은 slot에 새 draftId를 만들 수 있으나 이전 write가 기존 draftId를 되살리면 안 됨.
- `startedAtClient`와 `lastEditedAtClient`는 UI와 로컬 저장용이며 임의 변경 가능. 서버는 인증된 writingSession의 `serverStartedAt`과 직접 받아들인 실제 본문 변경의 `serverAcceptedEditAt`을 갖는다.
- 서버 원문 길이는 기존 문서 제한과 일치: 본문 <=12,000자, 제목 <=500자, 질문 <=500자. **본문 없이 제목만 적거나 질문만 선택한 경우도 초안 저장/복원**; 아무 내용 변경이 없으면 초안 생성 안 함.
- 원문 필드 `body/title/referencePrompt`는 단일필드 인덱스에서 제외. TTL timestamp `expiresAt` 인덱스 면제 여부 포함 검토. collection group TTL은 운영 비용 승인 전 적용 금지.
- terminated draft의 원문은 즉시 비우고 terminal/tombstone + writingSession 거절 상태를 남긴다. 서버가 tombstone을 정리한 후에도 **없는 세션으로 upsert를 새로 생성하는 경로는 금지**.
- `baseRevision`을 로컬/서버에 모두 보관, 다른 기기에서 정식 일기를 이미 수정/삭제했다면 수정 저장과 자동 덮어쓰기를 금지.

## 5. 서버 API / 계약 (직접 쓰기 대신 인증 API 경계 권장)

추천: Toss 인증 코드 검증 → 브리지 mTLS 확인 → Firebase Custom Token으로 로그인 → 서버 API에서 Firebase ID Token 검증 → Admin SDK 트랜잭션. Admin SDK는 Rules를 우회하므로 **API의 UID·세대·날짜·원문 검증 필수**. 직접 Firestore writes를 택하려면 Rules로 동등한 보호가 실제 가능한지 에뮬레이터에서 증명.

| 작업 | 요청 | 반환/차단 |
|---|---|---|
| `beginDraft` / POST `/draft-sessions` | mode, entryDate, entryId?, baseRevision?, draftId, requestId | 서버에서 현재 today/yesterday 또는 기존 entry의 원래 날짜 확인 후 sessionId, accountEpoch, contentEpoch, serverNow |
| `getDraft` / GET `/drafts/:slot` | 인증된 UID로 1개 슬롯만 조회 | active + expiresAt > serverNow일 때만 원문/버전 응답, 없으면 null |
| `putDraft` / PUT `/drafts/:slot` | draftId, sessionId, mutationId, expectedServerVersion, clientChangeSeq, 원문, 선택 날짜 | version CAS·owner/epoch 검증, serverVersion+1, accepted server clock 및 expiry ACK |
| `closeDraft` / POST `/drafts/:slot/close` | draftId, sessionId, mutationId, reason=discard/replace | 해당 세션 terminal 처리, body/title/prompt 제거, 후속 write 거부 |
| `commitEntry` / POST `/entries/commit` | draftId, sessionId, stableEntryId, expectedRevision?, **최신 로컬 본문**, mutationId | 일기+entryIndex 저장 ACK, 해당 초안 terminal 처리. 중복요청 1개만 생성 |
| `getCommitStatus` / GET `/entries/operations/:mutationId` | 인증 token | 완료 여부/entryId 반환, 원문 로그 금지 |

- 인증·권한 실패: 401/403, 기대버전 불일치: 409, 만료/종결/epoch 변경: 410, 날짜/필드 잘못됨: 422, throttle: 429, 미연결: 503 등으로 정규화. 사용자 UI에는 status code를 표시하지 않는다.
- 최신 `mutationId`가 재전송되면 동일 결과 또는 현재 상태만 반환. 이전 `mutationId`가 늦게 도착하면 서버 최신 문서를 덮어쓰지 않는다. `expectedServerVersion` 비교·트랜잭션 필수.
- 신규 draftId의 `putDraft`는 **서버가 이미 생성/검증한 writingSession**에 속해야만 허용. 임의 새 session ID를 가진 request가 원문을 생성하지 못한다.
- 서버 ACK가 유실된 경우 `getCommitStatus` 또는 `getEntry`로 성공 여부 확인 후 재시도. 저장 성공을 알기 전에 '완료' 화면/눈꽃 모션을 보여주지 않는다.
- 기기가 완전히 오프라인인 채 명시 취소했다면 로컬 `close-pending`에 **취소 의사**를 저장하여 다시 열었을 때 복원 후보에서 제외하고, 온라인 복구 후 server close부터 처리. 서버와 다른 기기의 정보는 close ACK 전까지 남을 수 있음을 문서화.
- 정식 저장 때 기존 자동저장 큐를 취소하고 현재 최신 원문을 commit에 포함. 성공 시 초안 remote close와 원본 commit을 원자적 처리하면 최선, 아니면 idempotent 완료 영수증+늦은 write 차단.
- 모든 기록 삭제/탈퇴로 `contentEpoch/accountEpoch`가 바뀌면 이전 기기의 pending write, draft restore, commit을 전부 차단.

## 6. 동기화·복원 우선순위 (계정 확인 후 해당 CTA에서만 실행)

| 로컬 | 서버 | 동작 |
|---|---|---|
| 없음 | 없음 | 새 작성/기존 원문 수정으로 바로 진입 |
| 없음 | 유효 | 해당 CTA에서 서버 초안 복원 안내 |
| 유효 | 없음 | 로컬 초안 복원 안내. 원래 날짜 저장은 writingSession 확인 |
| 같은 draftId 및 같은 데이터 | 같은 데이터 | 하나로 합친 복원 안내 |
| 같은 draftId, 로컬 미ACK 변경분 있음 | 서버 이전 버전 | 로컬 최신 내용 보호, CAS로 재동기화 시도 |
| 같은 draftId, 서버가 타 기기에서 더 높은 버전 | 불일치 | 자동 덮어쓰기 금지, 양쪽 보관. 간단한 충돌 안내 및 제품 미정 선택 기록 |
| 다른 draftId로 같은 슬롯 | 서로 유효 | 무조건 마지막 write 승리 금지, 두 후보 보존. 사용자 선택 UX 미승인 시 safe-block |
| closed/committed/expired | 무엇이든 | 복원 후보 제외, 로컬 세대·커밋 확인 |
| Auth/계정 상태 불명 | 로컬 있어도 | 이전 계정 원문을 잠깐이라도 화면에 노출 금지 |

- **서버에 성공적으로 동기화된 마지막 초안까지만** 다른 기기에서 복원 가능하다. 동기화 사이에 새로 적은 마지막 문자는 로컬에만 있을 수 있음.
- 원본 `entryId`의 최신 `baseRevision`을 수정 CTA/commit 시 서버 조회하고 다르면 기존 입력을 보존한 채 최신 원문 확인 안내.
- 동시편집은 드문 상황이라 복잡한 공동편집/diff UI는 MVP에서 제외하지만, 데이터 유실 없는 최소 conflict 흐름은 구현.
- 새 일기 초안은 새 일기 CTA, 수정 초안은 같은 entryId의 수정 CTA에서만 검사하며, 앱 시작 시 일괄 초안 열람/팝업 절대 금지.
- **전체 완성 일기의 기기 사본 캐시를 이 기능과 혼합하지 말 것.**

## 7. 12시간 만료와 날짜 앵커의 검증 한계

- UX 정의는 마지막 실제 입력 변경으로부터 12시간. 단순 서버 재전송, 조회, 세션 재진입으로 연장 금지.
- 로컬의 입력 변경은 그 기기의 `lastEditedAtClient`로 시간 계산하지만 신원/과거 날짜에 대한 서버 권한 증거가 되지는 않음.
- 서버는 실제 **변경된 원문을 받아들인 시간** `serverAcceptedEditAt` 기준으로 `expiresAt = +12h` 계산. 동일 본문 재업로드면 expiry 연장 금지. 로컬 입력과 서버 ACK 사이 2~30초 정도의 차이가 발생할 수 있으므로 양쪽의 만료 시각이 완전히 같다고 주장하면 안 된다. 일치시키는 UX는 서버 `expiresAt` 응답을 우선 사용.
- 기기 로컬 입력 중 완전 오프라인이었던 시각을 서버가 증명할 방법은 없다. 사용자가 원한 '12시간 안 복원하면 원래 날짜'를 **모든 네트워크 장애에 대해 무조건 보장**한다고 표시하지 말고 서버가 작성 시작 당시 검증한 날짜 앵커·세션 유예를 이용. 장시간 완전 오프라인 예외는 출시 전 승인/QA 게이트.
- 처음 신규 일기 작성에서 today/yesterday 선택 시 서버가 UID·서비스 날짜 경계(설정 00~04시)·선택 entryDate를 검증한 writingSession 발급. 날짜 선택을 바꾸면 서버 재검증. 수정은 원래 저장된 entryDate 고정.
- 서버가 승인한 유효한 작성 세션과 연결된 초안이면 자정·월말 경과 후에도 **처음 선택한 날짜로 commit**. 그 달의 sourceRevision/달력/눈꽃/도감/썸네일 재계산.
- 단말 시계 조작/임의 6개월 전 날짜/다른 사용자 session 재사용 금지.
- 서버 `expiresAt`이 이미 지났다면 실제 TTL 물리삭제를 기다리지 않고 조회·복원·쓰기 차단. TTL이 통상 만료 후 지연되고 TTL 삭제는 유료이며, 초기 단계에서 실제 TTL 활성화는 별도 승인.

## 8. 보안·개인정보·비용

- Firestore `users/{uid}/drafts/{slot}`에서 본인 UID만 읽기. 서버 API writes만 허용한다면 Rules의 클라이언트 직접 write 전면 차단. 서버 Admin SDK는 Rules 우회하므로 ID Token 및 owner/epoch 검증.
- 다른 계정으로 바뀔 때 UI/메모리/Canvas/기기 Storage 접근을 **검증 전 차단**; A의 초안 1글자라도 B에게 보이지 않아야 한다.
- 서버에 초안 본문·제목·선택 질문을 새로 저장하는 기능이므로 실제 보존·삭제·관리형 백업 잔류와 개인정보처리방침 연계. 원문/Token/기기식별키를 로깅, 분석, CI, 오류 보고, 공개 Github에 쓰지 않는다.
- 종료 시 서버 초안 원문 즉시 제거, terminal session과 삭제 세대 남김. 휴지통 일기/전체 일기 삭제/탈퇴 시 관련 수정 초안·신규 초안도 무효화. 백업/PITR 복원 때 과거 초안이 되살아나지 않도록 deletion ledger/expired 검사.
- **Firestore Standard 공식 무료 할당량**: 쓰기 20,000회/일(무료 적용 데이터베이스 1개). TTL 삭제·PITR·백업 데이터/복원은 무료 대상 아님. Functions 등 API 운영 요금은 별도. 실제 리전·요금제 승인 전 원격 활성화 금지.
- 대략 5분 동안 계속 쓰는 이용자: 최초 1회+25초 간격 12회 내외 = 약 12~14 server draft writes/세션. 100명 × 13 ≈ 1,300 writes/일, 1000명 × 13 ≈ 13,000 writes/일(정식 일기/색인/기타 쓰기는 별도). **사용자 행태를 가정한 예시이지 실제 요금 견적 아님.**
- 입력 지연/SDK Storage 용량/복합 인덱스·원문 인덱스 면제/서버 재시도 폭주/기간별 비용을 실제 QA에서 계측.
- 공식 참고: https://firebase.google.com/docs/firestore/pricing , https://firebase.google.com/docs/firestore/ttl , https://firebase.google.com/docs/firestore/security/rules-conditions , https://firebase.google.com/docs/firestore/manage-data/transactions

## 9. 단계별 개발 및 PR 분리 (운영 배포 없이)

**D1: 클라이언트 초안 모델/로컬 저장소**
- `LocalDraftV2` 및 `DraftSlot`; v1→v2 안전 마이그레이션; 신규/수정 CTA 복원 트리거; 12h·KST; 800ms/4s, 로컬 pending 취소/계정 분리, 기존 팝업 유지.
- 단위/E2E: 같은 날짜의 2개 일기, 수정 대상 일기 ID, 만료/재입력, 뒤로가기, local write race.

**D2: 서버 모델/인증/Firestore 에뮬레이터**
- `DraftSyncGateway`, writingSession/date anchor, draft get/put/close, 원본 entry commit과 terminal 일관성, CAS/version/mutationId/epoch; 서버 사용량 제한.
- Firebase rules로 A/B 접근, 위조 UID, 재사용/만료/closed session, 다른 작성일·6개월 소급, 수정 원본 revision mismatch 검증.
- 실제 `backend/` 구조와 Node 버전에 맞춰 mock API/Emulator 구현. 외부 Functions 배포 금지.

**D3: local+server coordinator, React 연결**
- 독립 스케줄 800ms·4s / 최초 2.5s + 25s throttle, offline/backoff; 서버 불확실/중복/갈등 상태.
- 신규 CTA·수정 CTA만 복원 모달; 로컬/서버 원문 비교 후 유실 방지; 서버 마지막 ACK로만 정식 저장/작품 갱신.
- 테스트: 앱 전환, 강제종료, 다른 기기 서버 스냅샷 복원, 동일 날짜 다른 entry, 저장/취소 후 late write, KST 00시·03시·월말.

**D4: 회귀·비용·실환경 승인**
- `npm run check`, `npm run test:e2e`, `npm run test:firebase`, `npm run test:ait`, .ait 리뷰 빌드와 Android/iOS QA.
- 각 단계 Draft PR과 실제 테스트 수/commit SHA/현재 브랜치, PASS·FAIL·BLOCKED 보고.
- 운영 API/mTLS/Firestore Rules/TTL/백업/PITR·비밀값/요금/실사용 원문/`main` 병합은 **사용자가 단계별 명시 승인하기 전 금지**.
- 작성 완료된 모든 일기의 기기 전체 사본은 **D1~D4와 전체 실제 백엔드 플로우 검증 완료 후** 별도 계획.

## 10. 필수 회귀 QA (추가 24개)

| ID | 상황 | 반드시 통과할 조건 |
|---|---|---|
| DD-01 | 신규 입력 30회 | 기기 write 30회 아님, 마지막 내용 정확 |
| DD-02 | 첫 입력 후 2.5초 idle | 서버 초안 첫 ACK |
| DD-03 | 5분 지속 입력 | 서버 20~30초 쓰기 제한, 로컬은 max4초 |
| DD-04 | 5분 무변경 대기 | 서버 write 0, 만료 연장 0 |
| DD-05 | 오프라인 2분 작성 | 로컬 최신 문장 유지, 서버 저장 성공 표시 금지 |
| DD-06 | 동일 사용자 기기 B | 서버 마지막 ACK 시점의 초안 복원 |
| DD-07 | 로컬 신규 문장과 오래된 서버 | 서버가 로컬 최신 문장을 덮지 않음 |
| DD-08 | 같은 날짜 두 일기 중 edit-A | edit-B 수정에서는 복원 팝업 없음 |
| DD-09 | 신규/수정 초안 동시 존재 | 각 CTA에서 해당 모드만 표시 |
| DD-10 | 23:59→00:10, 02:59→03:01 | 기록 날짜 고정 및 서버 승인 |
| DD-11 | 12/31→1/1 | 원래 월의 작품·일수에 반영 |
| DD-12 | 기기 시간 조작·UID 위조 | 과거 날짜/다른 계정 접근 거부 |
| DD-13 | 서버 upsert response 유실 | mutationId 멱등, 중복 없음 |
| DD-14 | 동시 기기 serverVersion 충돌 | 데이터 자동 덮어쓰기 없음 |
| DD-15 | 원본 일기 revision 변경 | 수정 commit 거부, 초안 유지 |
| DD-16 | 명시 취소/새로 작성 | 로컬·서버 초안 종료, old write 부활 없음 |
| DD-17 | 정식 일기 저장 직전 마지막 글자 입력 | 최신 본문 commit, ACK 이후 완료 표시 |
| DD-18 | 서버 저장 실패 | 원문·초안 유지, 완료 화면 없음 |
| DD-19 | 만료 12h 직전/직후 | 직전 복원, 직후 거부, TTL 지연 상관없음 |
| DD-20 | A→B 계정 전환 | 이전 A 원문/스냅샷/초안 1글자도 노출 안 됨 |
| DD-21 | 전체 삭제/탈퇴 후 오래된 기기 재접속 | 세대 불일치로 draft 재생성 안 됨 |
| DD-22 | SDK 종료/앱전환 | 서버 마지막 ACK까지만 다른 기기 복원 |
| DD-23 | 원문·키 누출 검사 | 사용자 실제 원문/토큰 GitHub·CI·로그 0 |
| DD-24 | 완료기록 기기 사본 feature | 초기 백엔드 검수 완료 전 OFF |

## 11. 명세가 해결하지 않은 점 (개발자가 임의 확정 금지)

1. 완전 오프라인에서 수정한 시각을 서버가 검증할 수 없어, 날짜 유예 허용 상한과 모든 오프라인 상황에서의 12h 보장 사이에 한계가 있다. 서버 날짜 앵커·보수적 동작으로 대응하고 출시 전 정책 승인 요청.
2. 동일 슬롯의 **서로 다른 두 draftId** 또는 두 기기에서 갈라진 원문의 선택 UI: 자동 덮어쓰기 금지, 양쪽 안전 보관. 사용자에게 물어야 한다면 별도 제품 결정 사항으로 표시.
3. 오프라인에서 명시 취소한 서버 사본은 온라인 재접속/서버 ACK 전에 다른 기기에서 잠시 보일 수 있다. 취소의 로컬과 서버 반영 시차를 거짓 없이 고지.
4. 정확한 서버 ACK 시각과 사용자 마지막 입력 시각은 최대 몇 초~수십 초 달라질 수 있다. 제품이 요청한 12h 만료 정책을 존중하되 서버가 증명할 수 없는 시각을 권한 근거로 사용하지 말 것.
5. 실제 토스 UID 재인증/Android·iOS QR/운영 TTL 요금·서버 기능 배포는 아직 미검증. 로컬 에뮬레이터 PASS를 운영 PASS로 표시하지 말 것.
