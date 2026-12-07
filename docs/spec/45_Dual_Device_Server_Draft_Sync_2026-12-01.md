# 다정록 | 신규·수정 초안: 기기 + 서버 이중 저장 설계 v0.1

> **날짜 정책 교체:** `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`가 우선. 서버 날짜 앵커의 과거 날짜 선택을 예외로 취급하지 않고, 가입월 1일~KST 오늘 내에서 정상 선택하도록 한다. 별도 48시간 날짜 저장 상한은 폐기. 초안 12h 보관은 유지.


> 2026-12-01 후속 논의. **[확정] 신규·수정 초안을 기기 + 인증된 서버 양쪽에 저장하도록 구현한다. 실제 Firebase 운영 DB·유료 TTL/Functions·실사용 데이터 배포는 별도 승인 게이트를 거친다.**
> **[확정] 완성된 일기 전체의 기기 내 영구 사본은 백엔드 연결 후 전체 플로우 정상 작동을 확인한 다음에 검토**한다. 이 기능과 초안 이중 저장을 혼동하지 말 것.
> 연계: docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md / docs/backend/claude-code-backend-implementation-2026-12-01.md / docs/qa/backend-end-to-end-release-matrix-2026-12-01.md

## 1. 왜 이중 저장인가

기기 내 초안은 갑작스러운 토스 내 이동·앱 종료·일시적 통신 오류에 유리하다. 인증된 Firestore 서버 초안은 새 휴대전화·다른 기기에서 이전에 서버로 동기화된 분량을 다시 불러오는 데 유리하다. 둘 다 **사용자가 명시적으로 저장한 정식 일기와 다르다**.

- 로컬 초안 저장: 입력 후 idle 800ms, 지속 타이핑 시 최대 약 4초마다 최신 스냅샷 write. 브라우저 테스트용 localStorage와 토스 공식 native Storage를 엄격히 분리.
- 서버 초안 동기화 **[추천·구현 시 성능검증]**: 최초 실제 입력 후 짧은 idle(예: 2~3초)이 발생하면 최초 서버 저장; 이후 변경은 20~30초 이상 모아 쓰기 빈도 제한(예: 마지막 성공 write로부터 20초 간격을 기본), 재시도는 지수 백오프. 다른 앱으로 이동할 때는 비동기 종료 통지가 보장되지 않으므로 best-effort flush만 수행하고 원문은 로컬에 남긴다.
- **서버 비용 최적화 목적:** 문장마다 Firestore 쓰기 금지, 변경 없는 동안 주기적으로 원문 재전송 금지, 같은 draftId에 덮어쓰기, 본문 단일 필드 색인 제외.
- 서버 동기화가 늦으면 다른 기기의 초안이 최신 몇 글자를 포함하지 않을 수 있다. 안내에 '어느 기기에서도 항상 모든 글자 복원' 등의 보장 금지.
- 최종 일기 save ACK 이전까지 초안은 초안. 서버 draft write 성공을 정식 일기 save 완료나 월별 그래픽 성장으로 처리 금지.

## 2. 사용자 복원 UX 정책: 기존 확정 사항 유지

| 진입 | 새 일기 초안 | 기존 수정 초안 |
|---|---|---|
| 앱 시작/홈·달력·도감 열기 | 팝업 없음 | 팝업 없음 |
| 새 일기 작성 CTA | 새 글 초안(서버/로컬)을 조회, 유효하면 복원 안내 | 수정 초안 때문에 팝업 없음 |
| 특정 일기 상세 '수정하기' CTA | 새 글 초안 때문에 팝업 없음 | **해당 entryId**로 조회한 수정 초안이 있을 때만 복원 안내 |
| 같은 날짜 다른 일기의 '수정하기' | 무관 | 그 일기의 entryId가 아니면 팝업 없음 |
| 팝업을 취소 없이 닫기 | 초안 보관, 시간이 늘지 않음 | 동일 |
| '새로 작성하기' 또는 '새로 수정하기' | 해당 모드·ID 초안을 기기/서버 모두 취소(경합 방지) | 동일 |
| 기존 '작성 그만하기' 명시적 선택 | 기존 팝업 문구 유지, 해당 초안 폐기 | 동일 |
| 정식 일기 저장 성공 | 서버 ACK와 해당 초안 폐기 확인, 완료/작품 반영 | 동일 |
| 수정된 원본의 서버 revision 불일치 | 자동 덮어쓰기 없음, 입력된 내용 보존 | 최신 원문 조회·초안 보존 후 안내 |

- **마지막 실제 내용 변경으로부터 12시간** 복원. 단순 앱 열기, 초안 조회, 팝업, 재개, 서버 재동기화 재시도로 만료 시각을 연장하지 않는다.
- 팝업 만료 시각은 KST 절대시각(오늘/내일/월일 + 오전/오후 시·분); 작성 버튼을 누르기 직전 또는 복원 누르는 시점에도 만료를 다시 확인.
- 원래 선택한 entryDate 및 수정할 entryId/revision이 유지된다. 12시간 내 유효한 새 글은 날짜 경계를 넘겨도 원래 날짜로 정식 저장할 수 있어야 한다(별도 server date anchor 정책 필요).

## 3. 인증/저장 경계 및 제안 스키마

Firestore 서버 초안은 **인증된 사용자 전용 개인정보**다. Toss 검증 코드→mTLS 교환→Firebase custom token/signInWithCustomToken/Rules 검증 전에는 서버 원문 draft를 저장하거나 읽지 않는다. getAnonymousKey를 서버 인증으로 사용하는 것을 금지한다.

권장 경로: users/{uid}/drafts/{draftKey}
- 신규: 고정 key 'new-current' (1인 활성 1개)
- 수정: 'edit-' + 실제 entryId (동일 날짜 다중 기록 안전)
- 해당 uid는 인증 토큰에서만 도출하고, Firestore Rules는 일치하는 uid만 접근 허용
- 필요한 경우 직접 클라이언트 write보다 서버 API/transaction 경계를 사용: date anchor, 내용 버전, contentEpoch 및 삭제 상태 검증이 Rules만으로 충분하지 않을 수 있음

제안 필드:

```ts
type SyncedDraft = {
  schemaVersion: 2;
  draftId: string;
  mode: 'new' | 'edit';
  entryId?: string;           // edit만
  baseRevision?: number;      // edit만; 원본 갱신 여부 확인
  entryDate: string;          // 처음 선택한 기록 귀속 날짜
  startedAt: string;          // 최초 입력 시각; 클라이언트 타임은 UX용
  lastEditedAt: string;       // 실제 입력 변경 시각; 클라이언트 타임은 UX용
  serverSavedAt: Timestamp;   // 마지막으로 서버가 받아들인 버전의 시간
  serverExpiresAt: Timestamp; // 서버가 검증할 보관 만료 경계
  version: number;            // 성공적으로 수락한 동기화 revision
  syncMutationId: string;     // 멱등 키 및 요청 경합 제어
  ownerEpoch: number;
  contentEpoch: number;
  title: string;
  body: string;
  referencePrompt?: string;
  serverSessionId?: string;   // entryDate를 서버가 처음 검증한 세션 식별자
};
```

- 백엔드 최종 문서 크기/본문 길이·제목 길이·필드 타입을 검증하고 schemaVersion을 명시. 임의 raw HTML/스크립트 렌더링 금지.
- 수정 초안은 원본 entryId 외에 관련된 서버 계정 ownerEpoch, contentEpoch, 원본 revision을 확인한다.
- client lastEditedAt/startedAt만으로 만료·과거 날짜 허가를 보장할 수 없다. 유효한 서버 입증 세션/서버 수락 시각과 사용자의 마지막 편집 시각의 차이를 관리한다.
- 로컬과 서버의 만료가 수 초~수십 초 차이 날 수 있으므로, 온라인에서는 서버가 서명/검증한 만료 메타를 우선하고 오프라인에는 로컬의 마지막 수정 시각을 참고하여 표시한다. 사용자에게 12시간을 지나서 복원할 수 있는 것처럼 표시하지 않는다.
- 12시간 지난 초안은 UI/서버 읽기에서 제외. TTL 삭제는 지연되므로 만료 검사와 물리적 삭제를 구분. 백업에 과거 draft가 들어갈 수 있으므로 백업 복원 시 **만료/삭제/탈퇴한 초안을 다시 노출하지 말 것**.

## 4. 두 저장소의 동기화·충돌 방지

1. 작성 입력 변경: 먼저 메모리 UI 반영 → 기기 autosave 예약 → 서버 변경 예약. server write가 실패해도 UI 입력을 보존.
2. 서버 전송: (uid, epoch, draftId, version/mutationId)로 멱등/조건부 쓰기. 늦게 도착한 옛 payload가 최신 문장을 덮어쓰지 못함.
3. 복원 CTA: 동일 계정 인증이 확인되면 기기 사본과 서버 사본을 함께 조회. 변경 내역이 일치하면 최신 유효한 원문을 보여줌. 
4. 로컬에 서버에 없는 최근 입력이 있으면 **서버 사본만을 이유로 로컬 새 입력을 폐기하지 않는다**. 두 기기에서 서로 다른 원문을 편집했다면 무조건 마지막 서버 write 우선 규칙을 적용하지 않는다. 드문 이중 기기 충돌 상황의 정확한 사용자 선택 UI는 [추가 UX 결정]으로 분리하고 임시로 보존/덮어쓰기 방지를 우선한다.
5. 기존 정식 일기의 baseRevision이 바뀌었으면 수정 초안으로 업데이트하지 않고 최신 원문 확인 안내.
6. '작성 그만하기', '새로 작성/수정', 정식 저장 성공은 **기기와 서버의 같은 draftId를 모두 닫는 작업**. pending write가 뒤늦게 도착해 초안을 재생성하는 일이 없어야 함. 서버에는 closed/tombstone+contentEpoch/버전 비교 후 일정 기간 뒤 물리적 제거를 사용할 수 있다.
7. 서버 삭제 실패/응답 소실: 해당 초안을 잠정 '종료' 처리하고 차기 복원 때 정식 일기 생성 여부와 tombstone/서버 상태를 확인; 이미 저장한 일기의 초안이 재등장하지 않도록 한다. 네트워크 끊김 중 사용자가 취소했다면 로컬 '취소 결정'을 보관했다가 동일 UID로 재연결될 때 서버에서 반영한다.
8. 전체 일기 삭제/탈퇴: drafts도 삭제 범위에 포함. contentEpoch/accountEpoch가 무효이면 이전 기기의 늦은 업로드·읽기·복원 모두 차단. 휴지통에서 개별 글 삭제/원본 삭제 시 관련 수정 초안 무효 처리.
9. 인증이 바뀌면 로컬 원문을 화면에 먼저 노출하고 사용자 검증을 나중에 해서는 안 된다. 서버 초안은 Firestore Rules + API 레이어 모두 사용자 A/B 격리 시험.

## 5. 날짜 서버 앵커(서버 저장 초안만으로 해결되는 것은 아님)

- 사용자가 새 일기 작성에서 오늘/어제 날짜를 처음 확정할 때 서버는 사용자의 인증/날짜 경계 기준으로 그 선택을 검증하고 **writingSession의 최초 entryDate와 serverStartedAt**을 남긴다.
- 이후 서버 draft body가 동기화되더라도 그 세션을 계속 연결. 원래 날짜로 정식 저장하려는 요청은 이 세션 유효성/owner/epoch를 검증.
- 서버 draft 자체의 client startedAt/lastEditedAt만 믿고 임의 수개월 전 날짜를 허용하면 안 된다.
- 사용자가 잠깐 오프라인이어서 서버 마지막 동기화 이후 내용을 더 수정한 상황은 로컬에 보존될 수 있지만, 서버가 원래 날짜 허용을 입증할 수 있는 기간/예외는 별도 정책 승인. **기기 로컬 12시간 보관 성공과 서버의 원래 날짜 허용이 항상 같다고 주장하면 안 된다.**
- 사용자에게 귀속 날짜를 몰래 바꾸거나 입력을 삭제하지 말 것. 충돌/오프라인에서 안전하게 다시 시도하도록 유도.

## 6. 비용·운영·개인정보 보호

- Firestore는 document read/write 단위 사용량이 있으므로 최초 업로드와 이후 20~30초 쓰기 제한값을 실제 사용자 작성 시간/구간별로 측정. 초안용 document에는 원문이 있으므로 단일 필드 인덱스 제외 및 진단 로그 원문 제외.
- 서버 초안은 12시간 이상 사용자 UI에 보이지 않도록 서버시각 검증; 자동 TTL 삭제는 지연될 수 있다. 이를 '12시간 후 서버에서도 즉시 완전 삭제'라고 표현하지 말 것.
- Firebase managed backup/PITR(별도 승인)을 쓰면 초안 원문이 과거 백업에 남을 수 있음. 개인정보처리방침에 보관/백업 잔류·삭제 방식이 정해져야 하며, 백업에서 현재 유효하지 않은 초안을 자동 재활성화하지 않는다.
- 새 휴대전화 복원은 **마지막 성공 서버 동기화분**까지만 보장 가능. 정식 일기와 달리 작성 초안 자체는 보조 안전망이므로 앱 삭제/강제 종료/서버 장애 상황에서 완전 복구를 약속하지 않는다.

## 7. Claude Code 작업 추가 요구(현재 구현이라고 오인 금지)

**실제 구현 계약, API별 요청/응답·정식 일기 commit·취소 후 지연 쓰기 차단·테스트 목록은 `docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md`를 우선한다.**

- PR #18 기존 신규 초안 autosaver를 **새 글/수정 모드별 key**로 확장하고, 각각 현재 entryId를 보존한다.
- authenticated repository 및 backend drafts collection/API/Rules를 새로 설계·테스트한다. 운영 DB가 없으므로 로컬 fake UID & emulator에서 먼저 검증.
- 화면은 읽기/쓰기/복원·서버 실패를 분리하고 초안 상태를 표시할 필요가 없다면 새로운 배지를 억지로 만들지 않는다.
- 저장 완료 시 server draft close/entry commit의 원자성·멱등성, 명시 취소 시 서버 드래프트의 지연 write 재생성 방지를 테스트한다.
- SDK native Storage, Firestore Emulator A/B, 새/수정 복원, 12h, 날짜 경계, 두 기기 로컬/서버 충돌, 전체 삭제 후 재업로드, TTL 늦음, 서비스 재진입 검증을 QA에 추가한다.
- 자동 테스트만 통과하고 앱인토스 실기기·실제 Auth가 미검증이라면 G8를 PASS로 처리할 수 없다.
- **작성 완료된 모든 일기의 기기 영구 복제는 이번 백엔드 전체 플로우 검증에서 제외하고 feature flag OFF 유지.**

공식 참고: https://firebase.google.com/docs/firestore/pricing , https://firebase.google.com/docs/firestore/ttl , https://firebase.google.com/docs/firestore/manage-data/enable-offline
