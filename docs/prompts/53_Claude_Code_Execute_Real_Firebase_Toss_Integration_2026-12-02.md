# Claude Code 실행 프롬프트 53 — 다정록 실제 Firebase/Toss 연결을 구현한다

## 요청의 핵심
사용자는 비공개 앱인토스 번들 **PR #28에서 기본 화면 실기기 검수를 마쳤다**. PR #29에서는 첫 진입 스플래시/첫 홈 안내를 추가했다. 이제 **Firebase Auth + Firestore + Toss 신원 검증을 실제 작동하도록 연결**한다. 이번 세션은 계획만 세우거나 기존 문서를 다시 정리하고 끝내면 안 된다. 승인 없이 가능한 코드 작업과 로컬/에뮬레이터 테스트를 실제 완료하고, 변경할 수 없는 외부 인프라에만 짧고 명확하게 승인 요청을 남긴다.

- 저장소: `EunseongOH/praise-diary`
- **기준 브랜치**: `feat/first-visit-onboarding-firebase-gate-20261202` (Draft PR #29)
- 상위 PR #28: `feat/entry-date-window-close-privacy-20261202`, SHA `f3ed0347dab6a50a7a1771766824ecbb54dc5231`
- 참조: `AGENTS.md`, `docs/spec/35~37`, `docs/spec/41~49`, `docs/backend/firebase-setup-and-approval-gates.md`, `docs/backend/toss-auth-mtls.md`, `docs/prompts/52_Claude_Code_Real_First_Run_and_Firebase_Gates_2026-12-02.md`
- Firebase 프로젝트 후보: `dajeongrok-a5f49`. **문서에 적힌 ID일 뿐 현재 연결 상태나 실제 존재 여부를 아직 확인하지 못했다.**
- 앱인토스 앱 `dajeongrok` / workspace 73565, 사용자가 PR #28 비공개 QR 번들을 테스트했다.
- 기존 개인정보 정책: 12시간 미완성 초안, 가입 월 1일부터 KST 실제 오늘까지 날짜 선택, 사용자별 하루 경계 00~04시 작품 마감, 지난 월 신규 일기는 기록만, 과거 작품 기존 글 수정·삭제는 최신 내용으로 정정, 삭제 시 원문/파생정보 제거. 코드에서 확인하고 유지한다.

## P0 — 실제 최신 상태와 컴파일 확인

1. `git status`, `git branch`, `git log -8`, `gh pr view 29`를 확인한다. 다른 작업의 변경분과 사용자의 미커밋 파일은 보존한다. PR #29의 최신 HEAD 및 진행 중인 CI를 확인하고 실패했다면 먼저 원인 분석·고친다.
2. PR #29에는 창가 스플래시/눈꽃 프리뷰/홈의 짧은 안내가 이미 구현되어 있다. 재구현하지 말고 미구현 연결만 한다.
3. 아래 **실제 코딩 대상**을 먼저 읽고 파일별 변경 지도를 짧게 작성한 뒤 즉시 구현한다:
   - `src/main.tsx`: 현재 기본 빌드는 항상 `show()`로 `sessionStorage` 데모 실행. `VITE_DRAFT_SYNC_EMULATOR`만 에뮬레이터 진입.
   - `src/data/backend.ts`: 현재 계정 기반 `DiaryBackend` 인터페이스.
   - `src/dev/emulatorBackend.ts`: 테스트용 예시만 있고 실제 Toss 인증 아님.
   - `src/data/access/tossSessionClient.ts`, `draftGateway.ts`, `firestoreRepository.ts`, `contract.ts`: 기존 구현 재사용.
   - `backend/auth/auth-service.mjs`, `toss-mtls-exchange.mjs`, `toss-anonymous-bridge.mjs`, `verified-user-id.mjs`.
   - `backend/drafts/draft-api.mjs`: 인증된 API 핸들러, 원문 저장/수정·날짜·서버 초안. **실제 서버로 배포되지 않음.**
   - `backend/firebase/firestore.rules`, `firestore.indexes.json`.
   - `src/screens/App.tsx`: backend 연결 시 `saveReflection`, `deleteOne`, `deleteAll` 등 일부 사용자 플로우가 아직 미연결. 이 화면을 실제 서비스처럼 노출하면서 작동하지 않는 상태로 두지 않는다.

## P1 — Google/Firebase 프로젝트 안전한 읽기 전용 점검

Claude Code 로컬 터미널에서 이미 연결된 사용자 계정만 이용:
- `firebase login:list`, `firebase projects:list`
- 필요한 경우 `gcloud auth list`, `gcloud config list`, `gcloud firestore databases list --project <검증된_프로젝트_ID>` 등의 **읽기 전용** 명령
- 실제 프로젝트 ID/프로젝트 표시 이름, 로그인 주체(비밀정보 없이), 프로젝트 소유/관리 권한, Spark/Blaze/결제, Firestore 생성 여부/리전, Firebase Auth/웹앱 등록, Cloud Run·Functions·Secret Manager 및 예산 설정 상태를 표로 기록.
- 대상 프로젝트가 없다면 임의로 다른 프로젝트를 만들거나 연결하지 말고 **현재 목표 Firebase 프로젝트가 없는 상황을 명확히 보고**한다.
- 사용자 요청은 Firebase를 사용한 개발 진행에 대한 승인이다. 하지만 **결제 연결·Blaze 전환·리전 고정 DB 생성·서비스 계정 권한 변경·운영 리소스 배포·Secret Manager 값 기록/교체**까지 포괄 승인된 것은 아니다. 이런 변경 직전에는 대상·필요성·비용 리스크·되돌리기·범위만 간결히 제시하고 명시적으로 승인을 받는다.
- 이미 존재하는 리소스는 변경 전 읽기 전용 현황/백업/설정 diff를 기록한다. `firebase deploy` 전체 실행 금지.

## P2 — 실제 Toss 인증과 Firebase 로그인 경로 구현

**실제로 배포 전에도 코드와 모의 인증 테스트를 끝내야 한다.**

정확한 신원 검증 순서:
`Apps-in-Toss SDK 1회성 인증 코드 발급 → 서버 mTLS 교환과 검증 → HMAC 기반 안정적 UID → Firebase Admin Custom Token → WebView Firebase signInWithCustomToken → ID Token 검증 → GET /account`.

- SDK 3.12.0에서 정확히 어떤 메서드와 응답 타입을 제공하는지 **현재 설치한 패키지 타입 선언/공식 문서로 검증**하고 사용한다. 이름을 추정하지 말 것. 특히 `getAnonymousKey()` 값만을 인증 증거로 쓰지 않는다.
- `User.createAnonymousKeyAuthCode()` 또는 현재 공식 SDK에 맞는 인증 코드 발급 기능을 확인하고 단일 어댑터에 캡슐화한다.
- `backend/auth/*` 기존 핸들러를 재사용하여 **실제 배포 가능한 서버 엔트리포인트**(예: Cloud Functions v2 또는 Cloud Run)를 작성한다. mTLS를 실제로 사용할 수 있는지, Secret Manager·TLS 지원·CORS 출처·최소 IAM을 확인한다. 인증 서버와 draft API 라우트를 필요 권한에 따라 분리한다.
- Firebase Admin SDK는 서버의 ADC/최소 권한을 사용하고 공개 JSON 서비스 계정 키를 앱/저장소에 넣지 않는다.
- `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`, `AUTH_UID_PEPPER`는 비공개 서버에서만 접근한다. 이 값은 PR, 로그, 채팅, `VITE_`, `.ait` 번들에 포함되지 않아야 한다. 기존 개인키를 확인할 필요가 있으면 실제 연결 테스트 프로세스 내에서만 사용하며 파일 내용은 출력/복사하지 않는다. `AUTH_UID_PEPPER`는 UID 안정성에 중요하므로 생성/교체/백업을 충분히 검토하고 승인한다.
- 인증 장애·서버 무응답·토스 권한 없음·계정 전환은 **실패를 명확히 표시하고 개인 기록을 다른 계정이나 기기 데모로 보여주지 않는다.**
- 로컬 모의 mTLS/코드 재사용 실패/위조 UID/토큰 만료/다른 계정 접근/invalid origin/계정 전환 재시도 테스트 추가.

## P3 — 앱의 실제 Firebase 부트스트랩(가장 중요한 구현)

- 새로운 `src/data/realBackend.ts` 같은 어댑터로 실제 Firebase Web SDK 초기화, 검증된 Toss 인증, `signInWithCustomToken`, `getIdToken`, Firestore Repository, 서버 `createDraftGateway`를 조립한다.
- `src/main.tsx`에 **명시적 빌드 플래그로만 켜지는** 실제 Firebase/Toss 초기화 경로를 만든다. 반드시 기존 샌드박스/리뷰/에뮬레이터와 분리하고, 플래그와 환경변수가 올바르지 않으면 `fail closed`.
- **중요:** 실제 로그인 실패 시 `show()`를 호출하여 `sessionStorage` 데모로 자동 폴백시키면 안 된다. 인증/네트워크 오류 화면에서 재시도, 가짜 저장 성공 금지. 세션 전환시 `root.unmount`/사용자별 캐시·화면 정리, 이전 사용자 데이터 노출 금지.
- 웹 Firebase 구성 `apiKey`/ `authDomain`/ `projectId`/ `appId`는 브라우저용 공개 설정일 수 있지만 정확한 프로젝트 값과 허용 출처 확인 후 사용한다. 서버 비밀은 무조건 별도.
- `GET /account`로 가입 월 1일·`ownerEpoch`/`contentEpoch`·서버 시각 동기화, 최초 접속 기록을 서버의 계정 트랜잭션으로만 처리한다. 기기 시각이나 클라이언트 가입일 값 신뢰 금지.
- 사용자 계정별 `preferences`, 기기·서버 초안, 작성일과 수정일, 기존 월별 작품의 `artworkExcluded` 및 `artworkClosedBefore` 유지.
- 로컬 에뮬레이터와 실제 Cloud Run/Functions 사이에 endpoint 경로, CORS, Firebase ID token 검증 계약이 일치하도록 하여 호출 성공/실패가 E2E로 검증 가능해야 한다.
- 기존 데모 `sessionStorage` 데이터를 실제 사용자 기록에 **자동 마이그레이션하지 않는다**. 개인 기록을 테스트 데이터와 섞지 않는다.

## P4 — 저장·조회·삭제·개인정보를 사용자 경험 전체에서 연결

우선 "첫 일기를 쓰고, 저장하고, 앱을 완전히 종료한 뒤 다시 열어도 그대로 보이는가?"를 실제 백엔드 성공 기준으로 삼는다.

1. 새 일기 저장/수정: `commitEntry` 서버 ACK 뒤에만 성공 UI/작품 모션. 저장 응답 유실 시 동일 mutation ID로 상태 확인·재시도하고 중복 생성 금지. 네트워크 실패 시 본문/질문/제목/날짜와 12시간 초안 보존.
2. 조회: 사용자별 `entryIndex`로 날짜·월별 목록, 실제 본문은 요청 시 불러오고 월별/커서 페이지네이션. **모든 월의 모든 일기 본문을 앱 시작 때 한꺼번에 읽지 않는다**. 작품 렌더링에는 그달의 기여 대상 기록만 안전하게 로드.
3. 같은 날짜의 여러 일기, 10개 달성 후 꺼내보기, 그날의 마음 덧붙이기(회고), 도감, 달력, 검색/목록 정합성.
4. 현재 backend 경로에서 차단돼 있는 `saveReflection`, `deleteOne`, `deleteAll` 등 문제 해결. Delete는 서버에서 실제 데이터와 인덱스/파생 데이터를 정리하고 성공했을 때만 화면에서 제거.
5. 휴지통 7일 보관/복원, 전체 삭제는 휴지통 우회, 탈퇴 시 데이터 파기·재가입 세대 차단/초기화, 삭제된 문장 작품 캐시/원문 복제에서 삭제, TTL·운영 정리. **미완성이라면 실제 사용자 대상 출시 불가**.
6. 온보딩: PR #29의 확정된 창가 스플래시/실물 12월 눈꽃/홈 한 번 안내를 서버 인증된 계정별 최초·재방문·이번 달 프리뷰 상태로 연결한다. device-local 마커를 실제 계정간 공유하지 않는다. 진짜 약관·동의 버전이 준비되지 않았으면 **가짜 동의 완료 처리하지 않는다**.
7. 완성 이후 한 기기/다른 기기 새 로그인과 마감 월·본문 수정 시 그래픽 재계산 정책 46~48 전부 회귀.

## P5 — 검수·CI·기기 번들

- Playwright 브라우저/앱인토스 리뷰, 320/390/430px와 200% 텍스트, 한국어 IME, 뒤로가기, 화면 낭독, 초안 12시간, 새로운 월 경계 0~4시, 날짜 선택, 익명 코드 검증, 인증 실패.
- Firebase Auth+Firestore 에뮬레이터 통합 E2E 두 사용자 및 **두 기기**: 사용자 A/B 자료 접근 차단, UID 전환, server ACK, 일기 중복/삭제/복원, 가입 월 제한.
- 실제 프로젝트 설정 단계가 승인되면 가상 계정 두 개, 실제 토스 QR, 실제 Firestore 저장/재진입 복원을 테스트. 서버 SDK/출처의 실제 값은 추측하지 말고 검증.
- `npm run check`, `npm run test:firebase`, `npm run test:draft-sync`, `npm run test:auth`, `npm run test:e2e`, `npm run test:ait`, `npm run check:secrets`, `npm run bundle:ait:review`을 실행하고 실패 시 고친다.
- `package-lock.json`을 생성하고 `npm ci` 기반 CI로 재현성을 확보하되, **이미 배포한 PR #28의 .ait SHA를 바꾸지 않는다**.
- 실제 backend 통합 빌드는 샌드박스 데모와 이름/메타/표시를 분리. 새 비공개 .ait 자동 업로드는 **사용자의 별도 승인 후** 진행한다. 기존 PR #28 deploymentId를 덮어쓰거나 공개 출시하지 않는다.

## 작업 방식·허용 범위

- **지금 승인받은 범위**: GitHub 코드 변경, 새 분기·Draft PR, 읽기 전용 클라우드 프로젝트 상태 확인, 로컬/에뮬레이터 테스트, 검수 문서, 리뷰용 빌드 생성.
- **변경 전 승인 필요**: Firebase/Google Cloud에서 결제/요금제 변경, Firestore DB 생성·리전 선택, 기존 프로젝트 Rules/색인/API/Auth/IAM 변경, Cloud Run·Functions 배포, Secret Manager 기록, 실제 데이터 쓰기/삭제, 앱인토스에 새 번들 업로드·출시.
- 결제/리전/권한/Secret은 승인받은 특정 단계에만 범위를 한정한다. 이전에 앱인토스 비공개 데모 업로드를 승인한 사실이 새 배포 승인으로 확장되지 않는다.
- 이미 명확한 구현 사항은 승인 질문으로 막지 말고 코딩을 계속한다. Cloud 인프라 변경이 막힌 경우 **그 외 코드·에뮬레이터 테스트부터 끝내고**, 막힌 작업·최소 승인 요청만 보고한다.
- 사용자의 기존 GitHub PR #17~29와 커밋을 절대 리셋/강제 푸시/무단 병합하지 않는다. 새 기능은 별도 Draft PR로 관리.
- 임시로 실제 토스 검증을 우회하는 Firebase 익명 로그인, 공개 읽기/쓰기 규칙, 모든 사용자 공유 계정, 클라이언트 소유 UID 사용 금지.

## 작업 종료 보고 형식(프로젝트 개발자·리뷰어 대상)

1. 완료한 **실제 동작 코드**, 파일/기능, PR/커밋.
2. Firebase 프로젝트 **읽기 전용 확인 결과**: 프로젝트 ID·리전·요금제·DB·Auth·호스팅·IAM. 확인하지 못한 것은 추정 없이 `BLOCKED`.
3. 앱 첫 진입→토스 인증→Firebase Auth→일기 저장→완전 종료→재진입→불러오기까지 **각 단계의 PASS/FAIL/BLOCKED**.
4. 서버와 앱의 코드 경계, Firebase Rules/인증, 개인정보·비밀값 검사 결과.
5. 남아 있는 기능과 출시 차단 항목, 비용·마이그레이션·리전 리스크.
6. 추가로 필요한 **정확한 외부 승인 1~3가지**(예: 기존 Firestore DB가 없어서 서울 리전 새 DB 생성). 승인되기 전엔 실행 안 한 것 명시.
7. 다음 테스트 번들을 빌드할 수 있는지, 무엇을 실제 토스 QR에서 검증할 수 있는지.

**중요:** 이번 요청을 "아직 Firebase 연동 전입니다"라는 설명/문서 작성만으로 마무리하지 않는다. 실제 코드·테스트를 지금 구현한 뒤, 권한/결제 등 외부 조건에서만 멈춘다.
