# Claude Code 구현 프롬프트 — 가입 월 기준 자유 날짜 선택 + 캘린더 홈 진입

> **최신 확정(지난달 작품 마감 정책):** `docs/spec/47_Past_Month_Diary_Artwork_Freeze_2026-12-01.md` 우선. 지난달 일기는 기록 가능하지만 작품에는 반영하지 않는다. 날짜 선택기 안내 문구는 사용자 원문 그대로 적용한다.

다음 본문을 Claude Code에서 다정록 저장소에 전달한다. 이번 목표는 **정책 문서만 작성하는 것이 아니라 코드를 수정하고 테스트·Draft PR까지 만드는 것**이다.

---

너는 다정록(Dajeongrok) 미니앱의 시니어 프로덕트 엔지니어·UX 디자이너·보안 리뷰어야. 최근 사용자 의사결정에 따라 기존 "오늘/어제만 작성"을 완전히 교체해줘.

## 0. 반드시 읽을 문서와 현재 브랜치

- GitHub: https://github.com/EunseongOH/praise-diary
- **신규 최우선 정책:** `docs/spec/46_Entry_Date_Window_and_Calendar_First_Write_2026-12-01.md`
- 기존 날짜 정책(이 문서와 충돌하는 오늘/어제 제한은 폐기): `docs/spec/12_날짜설정_기록접근_특별목표_정책.md`
- 기기+서버 초안 및 사용자 인증: `docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md`
- 서비스 전체 정책: `docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md`
- QA: `docs/qa/backend-end-to-end-release-matrix-2026-12-01.md`
- 디자인 시스템: `design-system/principles.md`, `src/styles/tokens.css`, `src/styles/components.css`
- 코드: `src/screens/HomeShell.tsx`, `src/screens/WriterLayout.tsx`, `src/screens/App.tsx`, `src/lib/date.ts`, `src/data/draftRecovery.ts`, `src/data/draftSync.ts`, `src/data/access/contract.ts`, `src/data/backend.ts`, `src/dev/emulatorBackend.ts`, `backend/drafts/draft-api.mjs`, 관련 Firebase tests.
- 현재 stacked Draft PR 순서: **#17 → #18 → #19 → #20 → #21 → #22 → #23 → #24**. 사용자 정책 문서가 추가된 가장 최신 브랜치와 PR #24 HEAD를 보존하며 **별도 구현 branch + Draft PR**에서 작업. `main`이 최신이라고 가정하지 마.

작업 전 git status, PR base/HEAD, 겹치는 다른 세션 변경, 기존 CI baseline 확인. reset/force push/rebase/임의 병합 금지.

## 1. 새로운 날짜 정책 [이미 사용자 확정]

- **전역 가장 빠른 기록 날짜 = 2026-12-01**.
- 이용자는 가입한 **달의 1일**부터 오늘까지 기록 가능. 예: 2027-03-20 가입 → 2027-03-01부터 2027-03-20까지 가능.
- 서버 최소값: `max('2026-12-01', firstDayOfMonth(serverVerifiedJoinedAtKST))`.
- 서버 최대값: **서버가 확인한 KST 실제 달력상 오늘**. 미래 날짜는 선택/저장 불가.
- 가입 월은 클라이언트가 보내는 날짜가 아니라 토스 인증을 거쳐 생성된 **서버 최초 가입시각**으로 고정하고 앱 재설치·재로그인·기기 변경 후에도 유지. race-safe 최초 bootstrap/재가입 lifecycle 반영.
- 하루 마감 시각 00~04시는 홈에서 제안하는 **기본 날짜**에만 사용. 그 날짜가 신규 가입자의 허용 범위보다 이르면 가장 빠른 유효 날짜로 보정. 기존 초안의 날짜를 몰래 보정하지 말 것.
- 기존 today/yesterday 신규 작성 제한, 서버 `maxSessionMs=48h` 과거 날짜 예외는 제거. **초안 마지막 수정 후 12시간 복원 조건은 유지**.
- 기존 저장 일기 수정은 원래 `entryDate` 고정, 수정 자체의 날짜 정정 UI는 이번 범위 밖.
- 뒤늦은 과거 날짜 신규 작성은 **해당 월의 기록·달력·목록·검색에만 귀속**. **지난 월 마감 그래픽·도감 작품·인정 일수는 갱신하지 않음**. 현재 진행 월은 정상적으로 작품에 반영. 같은 날짜 여러 편 허용. 최신 정본: `docs/spec/47_Past_Month_Diary_Artwork_Freeze_2026-12-01.md`.

## 2. 화면 구현 요건

### 그래픽형 홈
- 상단 +와 하단 '칭찬 더하기'는 그래픽에서 보고 있는 월과 관계없이 **오늘이 기본 날짜**.
- 화면 상단의 신규 작성 날짜 버튼을 통해 이후 자유 변경 가능.

### 캘린더형 홈
- **빈 날짜도 선택 가능**. 현재 `HomeShell.tsx`는 글이 있는 날짜만 활성화되고 클릭 즉시 기록 목록으로 이동하므로 이를 수정해야 함.
- 날짜 1회 탭은 `selectedDay`로 선택·강조. 상단 +와 하단 작성 CTA는 해당 날짜로 신규 작성. 아무 날짜도 선택하지 않았다면 오늘.
- 기록이 있는 날짜는 날짜 선택 기능과 **기존 기록 보기 동선**을 모두 보존(예: '이날의 칭찬 보기' 별도 CTA).
- 미래·가입 이전 월은 날짜 선택 비활성화. 월 이동·그래픽 모드 전환 시 선택 초기화. '오늘' 마커와 '선택' 마커 시각/ARIA 구분.
- 홈에서 12월 월을 보고 있어도 날짜가 선택되지 않으면 12월 1일 등 임의 날짜로 추측하지 말 것.

### 신규 일기 작성 화면
- 오늘·어제 CompactSelect를 **월간 캘린더 날짜 선택 UI**로 변경. 상단 현재 날짜를 눌러 선택하고, 월/연도 이동·오늘로 이동 제공.
- 제한 범위에 따른 비활성화와 키보드/스크린리더/폰트 200%/화면 너비 320/390/430 테스트.
- 날짜 변경 때 기존 입력 제목·본문·질문은 보존. 날짜는 기기·서버 초안에 저장되고 날짜 세션도 재검증.
- 과거 날짜에 '오늘 무엇을...' 같은 표현이 어색해지지 않도록 회고 문구 정책을 검토해. 질문 유형 분류를 화면에 표시하지 말 것.
- 수정 화면은 원래 기록 날짜 표시만 유지, 날짜 변경 버튼 없음.

### 초안/복원
- 기존 새 글 12시간 기기+서버 이중 저장 및 수정 중 초안 정책 그대로.
- 복원할 초안이 있으면 **복원된 초안의 날짜가 기본**. '새로 작성하기'를 선택할 경우에는 원래 클릭한 CTA의 날짜 컨텍스트를 적용(이전에 선택한 캘린더 날짜).
- 너무 늦게 도착한 날짜 검증 응답이 최신 선택을 덮지 못하도록 cancellation/version 검사.
- 서버 연결 실패에 '저장 완료' 표시하지 말고 작성 중 내용 유지.

## 3. 실제 서버 코드

- 현재 `backend/drafts/draft-api.mjs`는 **오늘/어제 제한 + 최초 세션 기준 최대 48시간**을 구현함. 둘 다 이 정책과 충돌하므로 새 범위 검증으로 교체.
- server firstJoinedAt / joinedAt을 `userLifecycle/{uid}` 등 서버 전용 경로에 **서버 시계로 한 번만 생성**. 기존 가상 계정/기존 UID와 가입일 보존 정책 정리.
- `getAccount`나 안전한 bootstrap으로 서버가 검증한 earliestEntryDate를 로그인 클라이언트에 반환. UI가 가입일을 추정하지 않음.
- `beginDraft`, `putDraft`, `commitEntry`마다 서버 가입 월·미래 날짜 및 인증 세션·epoch 검증. 기기 날짜 조작/임의 UID 요청 거부.
- 기존 일기의 수정은 원본 날짜 고정+revision check.
- maxSessionMs의 48시간 상한은 제거하되 12시간 inactivity 만료·취소 후 재활성화 방지 유지. 정상 과거 날짜 작성은 date exception이 아님.
- 토스 mTLS 인증서와 개인키/pepper는 열거나 채팅·로그·GitHub에 노출하지 말 것. 운영 Firebase/Secret Manager/Functions/TTL/유료 기능은 별도 사용자 승인 없이 변경하지 마.

## 4. 구현 단계

**D0:** 기존 #24 작업 상태·날짜 정책·UI 회귀·가짜 테스트 가입일 정의.

**D1:** 새 날짜 범위 pure helper + 서버 가입월 초기화 + server API/Rules 보안 + 유닛·Emulator 테스트. 날짜 조작·가입월 우회 금지부터 완료.

**D2:** 신규 Writer 날짜 캘린더 + HomeShell 날짜 선택 상태(빈 날 포함) + 작성 CTA 기본값·초안 복원 컨텍스트. 기존 디자인시스템 사용; 복잡한 외부 캘린더 라이브러리를 무조건 추가하지 말 것.

**D3:** 기기·서버 초안 날짜 변경, 12h, **현재 월 작품만 반영하고 마감 월은 고정**, 간단한 QA E2E. 테스트 `DATEWIN-01~22`와 기존 DD-01~24를 검사.

**D4:** npm run check / test:e2e / test:firebase / test:draft-sync / test:auth / test:ait, 동일 날짜 복수 글, 계정 A/B, 저장·취소·복원, 320/390/430px, 실기기 BLOCKED 항목 보고.

각 단계 **직접 코드 수정과 자동 테스트를 수행**하고 Draft PR을 만들어줘. 최종 한국어 보고에 실제 테스트 명령·숫자·commit/PR URL과 남은 BLOCKED를 포함. 문서만 작성하고 코드가 적용됐다고 주장하면 안 돼.

## 5. 출시 차단과 우선순위

- P0: 다른 사용자 기록 노출, 가입 전 날짜/미래 날짜 서버 우회, 저장 ACK 없는 성공 화면, 사용자 원문 손실, 삭제·탈퇴 후 기록 부활.
- P1: 일반적인 날짜 선택·작성·읽기, 현재 월 그래픽만 갱신하는 사용자 기기 UX.
- P2: 아주 드문 2기기 동시 경합의 고급 비교 화면, 특이 시간 조작·장시간 오프라인의 추가 편의 기능. 기존 안전장치는 유지하되 UI 고도화는 후순위.
- 작성 완료한 일기의 전체 기기 사본은 **현재 백엔드 전체 플로우 검수 이후**로 미룬 기존 결정 유지.
- 운영 토스 인증·Firebase 연결·mTLS 비밀값 등록, main 병합은 사용자 승인 전 금지.

---
