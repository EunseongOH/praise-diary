# Claude Code 작업 지시 — 다정록 첫 진입 UX 정식화 + Firebase 실제 연결

## 입력

- 저장소: `EunseongOH/praise-diary`
- PR #28 HEAD: `f3ed0347dab6a50a7a1771766824ecbb54dc5231`
- PR #28의 비공개 `.ait` 샌드박스는 토스 앱에서 기본 화면의 작동을 실제로 확인한 상태. **데모 일기는 sessionStorage라 영구 보관되지 않는다.**
- 이번 후속 문서: `docs/spec/49_First_Visit_Home_Guidance_and_Firebase_Connection_2026-12-02.md`
- 세부 기준: 명세 36(창가), 37(실물 눈꽃 프리뷰), 41(스냅샷), 43~48(초안/날짜/마감/정정), `docs/backend/firebase-setup-and-approval-gates.md`, `docs/backend/toss-auth-mtls.md`, `AGENTS.md`.
- 사용자는 **Firebase**를 백엔드로 선택하고, 전체 사용자 경험이 느껴지도록 첫 진입 스플래시부터 홈 짧은 안내까지 연결하기를 요청했다.
- 별도 작업 중인 현재 브랜치 `feat/first-visit-onboarding-firebase-gate-20261202`의 내용을 먼저 확인·보존. 다른 브랜치를 임의 리셋하거나 PR을 main에 병합하지 말 것.

## P0. 최신 코드와 UI 브랜치 검수

1. GitHub 최신 상태 확인. 다른 세션과 겹치는 파일 수정 여부 확인.
2. 이 브랜치의 첫 진입 자동 미리보기 코드가 **앱인토스 샌드박스에서만** 켜지고, 실계정 인증 없이 실제 영구 저장을 표방하지 않는지 검증.
3. 기존 1안 `창가의 기록` 이미지와 워드마크/슬로건, 실제 눈꽃 프리뷰, 0.8초 재방문, 미구현 1월 양 작품 게이트 보존.
4. 첫 홈 안내는 단일 화면, 과도한 튜토리얼 모달 금지. 작성 CTA를 막지 않는 여백/동선/터치/접근성 검수.
5. QA: `npm run check`, `npm run test:e2e`, `npm run test:firebase`, `npm run test:draft-sync`, `npm run test:auth`, `npm run test:ait` 및 실기기 필수 항목. 실행 커밋을 정확히 표기.
6. 320/390/430px, 200% 글자, Android/iOS 토스 뒤로가기, 한국어 IME, reduced-motion, 웹뷰 복귀, 초안 보존, 빈 작품/기록 0일/기존 기록/다음 월. 가짜 프리뷰 일기가 DB나 기록 목록에 들어가지 않아야 함.
7. 검수 샌드박스 빌드를 새 CI 번들로 만들어도 **사용자 승인 없이 토스 콘솔 업로드, 공개 출시, main 병합 금지**.

## P1. Firebase 현황 **읽기 전용** 확인

기존 문서의 Firebase 프로젝트 ID 후보: `dajeongrok-a5f49`.

- `firebase login:list`, `firebase projects:list` 및 읽기 전용 조회로 **현재 로그인된 계정/권한을 먼저 확인**.
- 프로젝트 실제 존재 여부, Spark/Blaze, Firestore DB 유무·리전, Auth/Cloud Run/Cloud Functions/Secret Manager, IAM 권한, Google Cloud 결제 활성화 여부와 예산 알림 상태 확인.
- 설정을 아직 안 한 경우 그대로 보고. 사용자의 결제 정보/비밀키/인증서 파일 내용을 보여 달라고 하지 말 것.
- 다른 Firebase 프로젝트에 연결하거나 프로젝트를 새로 생성하지 말 것. 설정 변경, Blaze 전환, API 활성화, DB 생성, 리전 확정, Secret Manager 쓰기는 **현재 요청만으로 포괄 승인된 것으로 간주하지 말고 각각 구체적으로 설명한 뒤 승인받을 것**.
- 이미 있는 Firebase 자원은 덮어쓰거나 삭제하지 말 것.

## P2. 실사용 Firebase 연결 코드 개발(로컬/에뮬레이터까지는 승인 없이)

1. **Toss 검증 계정만** 허용. `createAnonymousKeyAuthCode()` → 서버 mTLS 토스 교환 → HMAC UID → Firebase custom token → `signInWithCustomToken` → ID token. 기존 `backend/auth/*` 재사용, 토스 일회용 코드 재사용·로그 유출 금지.
2. `src/main.tsx`에 검증된 실제 `DiaryBackend`의 앱 초기화 경로를 분리. 인증·계정 검사 완료 전에 개인 정보 UI 렌더링 금지. 인증 실패 시 앱이 데모 `sessionStorage` 쓰기로 폴백해서는 안 됨.
3. `src/dev/emulatorBackend.ts`는 개발 전용. 실제 QR 테스트에서는 `demo-dajeongrok-local` 또는 임의 `emulatorUser`를 사용하지 않아야 함.
4. `FirestoreDiaryRepository`, `createDraftGateway`와 기존 Firestore Rules·ID token 검증 구현 활용. server ACK 이후만 정식 저장 성공, 12시간 기기·서버 초안 및 UID 격리 보존.
5. Firestore에는 **한 번만 생성하는 최초 가입 월**의 시작점, 사용자별 안내 완료 상태, `artworkSeen`, 기록·달력·도감·회고 및 개인정보 파기 정책을 원자적으로 적용. `artworkSeen` 문서는 이미 있으니 불필요한 별도 collection 중복 금지.
6. 실제 계정의 '첫 방문'은 device-local 마커 대신 인증된 UID 및 서버 확인 이력을 사용. 브라우저 재설치·휴대폰 교체·로그아웃/계정 전환에도 다른 사용자 이력 섞이지 않음. 가입 동의는 실제 약관 버전과 시간·서버 상태를 기준으로 하며 **가짜 동의 완료 UI 만들지 않음**.
7. 월별 작품 미리보기 fixture 15편은 오직 프리뷰 렌더링에 사용하며 일기 DB/통계/Analytics에 전송하지 않음.
8. 현재 `App.tsx`에서 **backend가 있을 때 일부 기능이 아직 차단**됨: `deleteOne`, `saveReflection`, `deleteAll`, 삭제/수정/재로그인/도감 관련 경로를 점검하고 제대로 연결. 지원되지 않는 화면은 성공한 척하지 말고 출시 차단으로 유지.
9. 저장 후 다른 기기 재시작과 월별 기록/검색은 모든 원문을 무조건 불러오지 않는 달별 조회 및 필요한 부분의 페이지네이션을 고려하되, 보안/유실 위험 먼저.
10. 7일 휴지통, 전체 삭제, 탈퇴 서버 처리, 원천·파생 데이터 파기, 동의/약관, 재가입, TTL과 요청 제한은 **실사용 공개 출시 필수**. 구현되지 않은 기능을 출시 준비 완료로 보고하지 말 것.

## P3. 인증 브리지/Firestore 실제 연결 승인 게이트

- Cloud Run/Functions 선택은 Firebase Admin SDK + mTLS + secrets + 최소 권한을 검토해 제안. 서버에서 UID를 결정하고, 클라이언트 제출 UID/가입시각/날짜 위조를 거부.
- `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`, `AUTH_UID_PEPPER`는 Secret Manager에만 보관; 개인키 파일을 열거나 내용을 출력하지 않는다. `AUTH_UID_PEPPER` 교체/분실 시 UID가 변하므로 안전한 보관·복구 확정 전 등록 금지.
- Google Cloud 프로젝트·비용·리전·권한·배포·운영 데이터 등 **실제 외부 변경에 앞서 반드시 구체적인 변경 대상/가격/복원 방법과 승인 필요 여부**를 보고한다. 테스트/운영 환경 분리. Firebase Web 공개 설정값과 서버 비밀을 정확히 구분.
- 실기기에서 가상 계정 2개로 사용자별 접근 차단, 로그인/가입/서버 저장/복원, Rules, 서버 API, 비용/읽기 수·지연, 삭제/탈퇴를 검증한 뒤 다음 단계 진행.

## P4. 검수/QA/PR

- 신기능을 기기 2대/계정 2개에서 검증; 날짜 정책 46~48과 초안 DD 케이스 회귀.
- 단말 종료/재진입에서 **일기가 삭제되지 않고** 서버 재조회됨을 확인하기 전 실제 사용자 공개 금지.
- 사전 정의하지 않은 API, SDK 또는 정책 값을 추정해 동작하는 척 하지 말 것. Firebase 프로젝트 읽기 권한이 없으면 정확한 blocker 보고.
- 고정 의존성 버전과 `package-lock.json`을 추가하고 `npm ci` CI로 검증. 기존 검수 번들 SHA와 이전 PR은 보존.
- 완료한 기능/미완료 항목/보안 blocker/실행 테스트/commit SHA를 PR 본문 및 `docs/qa`에 **개발자·리뷰어 대상**으로 구체적으로 기록.
- **Draft PR**로만 제출. 사용자 승인 없는 main 병합·앱인토스 새 번들 업로드·공개 출시·유료 서비스 활성화 금지.

## 완료 보고에 포함할 것

A. 현재 업로드한 PR #28 UI 샌드박스와 새 기능 PR/브랜치 차이
B. 최초·재방문·새 달·홈 안내 화면 검수 결과 (스플래시 재생시간/터치 포함)
C. Firebase 프로젝트 **읽기 전용 현황** 및 필요한 계정 권한, 비용 발생 작업 목록
D. 로컬에서 실제로 구현한 Toss/Auth/Firestore/초안·일기 읽기/쓰기/삭제·회고/도감 범위
E. 실제 배포가 필요한 단계별 승인 요청(한 번에 포괄 승인 X)
F. 다음 비공개 테스트용 .ait 준비 상태와 실제 영구 저장 테스트가 가능한지
