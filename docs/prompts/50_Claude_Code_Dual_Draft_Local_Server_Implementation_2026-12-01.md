# Claude Code 실행 프롬프트 — 다정록 기기 + 서버 신규·수정 초안

> **후속 사용자 확정:** 날짜 정책은 `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`, 실행 프롬프트는 `docs/prompts/51_Claude_Code_Entry_Date_Window_Calendar_Write_2026-12-01.md` 우선. 아래의 오늘/어제 제한 및 48시간 유예 가정은 최신 정책으로 교체한다.


아래 내용을 **Claude Code의 현재 다정록 저장소 작업 세션에 그대로 전달**한다.

---

너는 다정록(Dajeongrok)의 시니어 풀스택 프로덕트 엔지니어/보안 엔지니어야. 사용자와 확정한 **신규 일기 초안·기존 일기 수정 초안의 기기+서버 이중 저장**을 실제 코드/테스트까지 구현해줘. 문서 요약만 하지 말고, 실제 저장소에서 안전하게 구현 가능한 단계는 끝까지 수행하고 통과 결과를 보고해줘. 다만 실제 Firebase 운영 프로젝트의 리전/DB/API/Rules/Functions/TTL/요금제/비밀값 변경과 `main` 병합·운영 배포는 **절대 명시적 승인 전 수행하지 마**.

## 0. 먼저 읽을 문서와 브랜치

- GitHub: https://github.com/EunseongOH/praise-diary
- **최우선 상세 명세**: `docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md`
- 제품 확정 정책: `docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md`
- 초안 동기화 정책: `docs/spec/45_Dual_Device_Server_Draft_Sync_2026-12-01.md`
- 전체 백엔드 단계: `docs/backend/claude-code-backend-implementation-2026-12-01.md`
- 회귀/보안 QA: `docs/qa/backend-end-to-end-release-matrix-2026-12-01.md`
- 기존 UX/전역 규칙: `AGENTS.md`, `src/content/copy.ts`, `design-system/principles.md`, `design-system/component-inventory.md`, `src/styles/tokens.css`
- 실제 Firebase 승인 게이트: `docs/backend/firebase-setup-and-approval-gates.md`
- 기존 PR 관계: **PR #17 → PR #18 → PR #19** (모두 stacked draft일 수 있으므로 최신 상태를 API/git으로 확인). `main`이 최신 앱이라고 가정하지 마.

우선 `git status`, HEAD, 현재 브랜치, remote PR head/base, 다른 개발 세션 변경분, Node/SDK/Firebase versions, 기존 전체 CI 결과를 확인하고 표로 보고해. 기존 변경을 덮지 말고 **별도 브랜치/Draft PR**로 안전하게 작업해. 강제 reset, clean, rebase, merge, push --force 금지.

## 1. 반드시 구현할 사용자 동작

1. **신규 작성 초안과 수정 초안을 각각 기기 + 서버에 저장**. 새 글: 작성 CTA에서만 복원 팝업. 수정: **해당 `entryId`의 수정 CTA에서만** 복원 팝업. 동일 날짜의 다른 일기에서는 절대 노출하지 마. 홈/달력/도감/앱 첫 진입 팝업 없음.
2. 초안 보관은 **마지막 실제 입력 변경부터 12시간**. 팝업에는 `오늘/내일/월 일 오전·오후 시 분` 형식의 KST 만료시각. 조회/복원/재접속/동일 원문 서버 재전송만으로 TTL 갱신 금지.
3. **기기**: 입력 idle 800ms, 연속 입력 시 최대 4초 간격으로 마지막 문장 스냅샷. **서버**: 최초 입력 idle 약 2.5초에 첫 저장, 이후 실제 변경이 있는 동안 약 25초(20~30초) 단위로 최신 스냅샷 1개 전송. 무변경 heartbeat 및 매 글자 Firestore write 금지. 비동기 오류에서는 로컬 원문 유지.
4. 신규 작성의 **처음 선택한 날짜 `entryDate`** 및 `startedAt` 보존, 날짜 경계/월말/자정을 넘어도 원래 날짜를 유지. 서버에서 처음 선택 날짜를 검증하는 writingSession/date anchor를 두어 과거 날짜를 조작할 수 없도록 해. 수정 초안은 기존 기록 날짜와 baseRevision을 유지.
5. 기존 `작성을 그만할까요? 아직 저장하지 않은 내용이 사라질 수 있어요.` 팝업 문구/UX 유지. 명시 취소, '새로 작성', '새로 수정'은 해당 기기/서버 draft를 종료. 종료 후 늦게 도착한 서버 autosave가 resurrect하는 결함 차단.
6. 사용자가 일기를 정식 저장하면 **서버 마지막 autosave 내용이 아니라 현재 화면의 최신 본문**을 entry commit으로 보내고, 서버 ACK가 있어야 저장 완료/눈꽃 성장·도감/달력 갱신. commit과 draft 종료는 atomic 또는 동등한 멱등성/복구 보장.
7. 사용자가 다른 기기에서 로그인해 복원하면 서버에 **마지막으로 성공적으로 동기화된 내용까지만** 복원. 로컬이 서버보다 최신이면 무조건 서버 내용으로 덮지 말 것. 동일 슬롯의 다른 draftId/동시 수정은 간단한 충돌·안전 보존 우선, 임의 병합 금지.
8. `users/{uid}/drafts/{slot}`의 본문은 Auth 완료한 본인만 읽기/쓰기. 서버 API의 Firebase ID Token 검증, owner/accountEpoch/contentEpoch, draftId, mutationId, expectedVersion, 12시간 유효성, 수정 원본 revision 및 deletedAt 검증. client가 uid나 단말 시각을 임의 보내 소급 권한을 얻지 못하도록.
9. Firestore TTL은 즉시 물리삭제가 아님. UI/API에서 만료 즉시 거부. 만료·명시 취소·전체 삭제·탈퇴·계정전환 후 원문 노출/재활성화 금지. 원문·비밀값을 로그/CI/GitHub에 저장하지 말 것.
10. **작성 완료 일기 전체의 기기 백업은 이번 구현에서 제외**. 백엔드 전체 플로우 검수 후 별도로 진행.

## 2. 코드 단계별로 실제 작업

- **Stage A — 현행 검수 및 타입**: PR #18의 `src/data/draftRecovery.ts`, `src/screens/App.tsx`, UI/Dialog, 기존 Firestore Repository·Rules·Toss bridge의 현상 확인. 기존 기능에 영향을 주지 않으면서 `LocalDraftV2`, DraftSlot(new-current/edit-{entryId}), DraftSyncGateway, v1 migration 및 계정/세대 스코프 적용.
- **Stage B — 로컬 mock/Firestore Emulator 서버 초안**: `beginDraft/getDraft/putDraft/closeDraft/commitEntry` 서버-side 계약 구현. UID auth, 날짜 앵커, CAS expectedServerVersion, idempotent mutationId, session 종료/TTL/tombstone, epoch 검증. Firestore direct client write가 불안전하면 deny하고 서버 API로 구현. 현재 PR #17의 Repository·Rules·Auth 테스트 활용.
- **Stage C — 실제 React 작성/수정 화면 통합**: 독립 local/server autosave scheduling, server failure/backoff, same-entry restore, KST 만료 팝업, 서버 ACK 및 불확실성 재조회, 정식 저장·취소 경합, 기존 작성 그만하기 경고 유지. 기존 도감/눈꽃·꺼내보기·회고 UX를 깨지 말아줘.
- **Stage D — 단위+에뮬레이터+Playwright 회귀**: `docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md`의 DD-01~DD-24와 기존 QA에 매핑. 빠른 타이핑/최종 글자, 12h, KST 자정·03시, 동일 날짜 2개 일기, 다른 사용자 A/B 권한, 기기 A/B 분기, 전체 삭제/탈퇴 epoch, 취소 후 늦은 write, 서버 ACK 분실을 테스트해.
- **Stage E — 안전한 결과물**: 각 작업 단위별 작은 Draft PR, GitHub SHA 및 base 보고, 기존 PR #17·#18·#19 내용 보존. `npm run check`, `npm run test:e2e`, `npm run test:firebase`, `npm run test:ait` 등 실제 명령과 통과 숫자를 보고. 실기기 Android/iOS QR, 실제 mTLS, 운영 Firebase 연결은 접근/승인 없으면 BLOCKED로 명시하고 해당 단계만 멈춰.

## 3. 중요한 예외를 숨기지 말기

- **오프라인 타이핑**의 마지막 입력 시각은 서버가 즉시 증명할 수 없음. 사용자가 고른 날짜를 원칙적으로 유지하면서 서버 보안 정책을 만족시킬 수 있는 writingSession/grace 범위를 설계하되, 보장할 수 없는 장시간 완전 오프라인은 제품/출시 미결정으로 보고.
- **서버 ACK 25초 간격**이므로 기기 변경 시 마지막 몇 글자는 서버에 없을 수 있음. 작성 중 실시간 전체 데이터 동기화라고 주장하지 말기.
- Firebase Standard의 TTL 삭제와 관리형 백업/PITR은 유료일 수 있음. 비용·개인정보처리방침·운영 프로젝트 변경은 별도 승인.
- 사용자에게 유효한 초안 복원 흐름을 보여주기 전 인증을 검증하고, A의 원문이 B 화면에 한 프레임도 뜨지 않게 해.
- 기존 '수정 중' 초안 보호는 현재 코드에 **없음**. 새 글만 복원하는 것을 완료로 표시하면 실패.
- 성공이 아닌데 성공 팝업/모션을 보여주는 결함, 일기 원문 소실, 사용자 간 원문 노출, 삭제 초안 재생성은 출시 차단 P0.

## 4. 작업 보고 형식

먼저 현재 코드/명세와 실제 구현의 차이를 정리해. 이후 각 Stage마다 **수정한 소스 경로, SHA, Draft PR URL, 테스트 PASS/FAIL/BLOCKED/NOT_RUN, Firebase Emulator 여부, 서버 실제 배포 여부, 남은 운영 승인 사항**을 한국어로 보고해.

**사용자가 위 정책을 확정했으므로 로컬 코드와 에뮬레이터 구현은 세부 추가 확인 없이 진행**하되, 운영 원격 배포/유료 기능/데이터 삭제/mTLS credential/main 병합은 별도 승인을 반드시 요청해.

---
