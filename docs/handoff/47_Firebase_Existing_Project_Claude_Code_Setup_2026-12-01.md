# 47 — 기존 Firebase 프로젝트 + Claude Code 연동 및 다정록 백엔드 구현 준비

> 2026-12-01 · **[사용자 제공으로 확인] Firebase 프로젝트 ID `dajeongrok-a5f49`가 생성되어 있음.** 콘솔: https://console.firebase.google.com/project/dajeongrok-a5f49/overview
>
> **[미확인]** 프로젝트가 어떤 Google 계정에 연결돼 있는지, 무료 Spark/Blaze 요금제인지, Firebase Authentication·Web App·Cloud Firestore·Functions·Storage를 이미 설정했는지, 데이터베이스 리전이 무엇인지, Google Cloud IAM 및 실제 쓰기 권한, Tos​​s 인증서/서버가 있는지는 이 문서 작성자가 확인하지 못했다. **프로젝트 ID가 있다고 DB가 있는 것은 아니다.**
>
> Firebase는 개인 일기 MVP의 우선 구현 후보로 구체화한다. **현재의 `DiaryRepository` 공급자 중립 계약은 유지**, 향후 Supabase/PostgreSQL 이관 가능성 보존. **이 문서만으로 실클라우드 활성화·프로젝트 요금제 업그레이드·데이터 쓰기·배포 승인이 이뤄진 것이 아니다.**

## 1. Claude Code 시작: 저장소/계정 경계

1. `git status --short`, `git branch -avv`로 로컬 미커밋 변경 먼저 확인. 실 작업 기준은 `docs/claude-code-full-audit-backend-handoff-20261201` (PR #16의 최신 문서+PR #15 기능). `main` 직접 작업 금지.
2. `gh auth status`, `gh api user --jq .login`으로 GitHub 쓰기 계정 **EunseongOH** 확인. **Firebase/Google 로그인은 GitHub 로그인과 별개**이며 GitHub와 같은 이메일일 필요가 없다.
3. 설치되어 있다면 `node --version`, `npm --version`, `firebase --version`, `claude --version` 확인. Firebase CLI가 없으면 공식 문서에 따라 `npm install -g firebase-tools` (또는 사용자가 승인한 방식으로 최신 CLI 설치).
4. 사용자가 **로컬 브라우저에서 직접** `firebase login`으로 해당 Firebase 프로젝트에 접근 가능한 Google 계정 로그인. 로그인 추가/전환은 `firebase login:add`, `firebase login:use` 등 현재 버전의 `firebase --help` 확인 후 수행. 계정 비밀번호·토큰·보안 인증 코드를 Claude 또는 채팅/저장소에 붙여넣지 않는다.
5. **읽기/상태 확인만 수행**: `firebase projects:list`에서 `dajeongrok-a5f49`의 접근 가능 여부를 확인하고, 공식 Firebase MCP의 project-info/list 도구로 실제 프로젝트 ID·요금제·등록된 Web App·Firestore DB/리전·Auth 상태·Rules·인덱스·Functions·Storage 존재 여부를 확인. **MCP에서 보이는 프로젝트 목록이 여러 개라면 이 ID 외에는 읽거나 쓰지 않음.**
6. 실 클라우드에 접근할 때는 가능하면 매 명령마다 **`--project dajeongrok-a5f49` 명시**. `firebase use --add`는 프로젝트 로컬 alias만 추가하므로 필요할 때만 사용. 공개 저장소에서 실 프로젝트 ID의 default alias가 들어간 `.firebaserc`를 무심코 공유하지 않도록 검토. **`firebase deploy` 단독 호출 금지**.

**중요:** 공식 Firebase MCP 서버는 로컬 CLI에서 로그인한 **Google 계정 권한을 그대로 사용**하며, Firestore 데이터 읽기/쓰기·Authentication·배포 관련 도구를 제공한다. 권한 있는 MCP 도구는 사용자의 개인 일기와 유료 서비스에 영향을 줄 수 있으므로 반드시 **읽기 전용 점검 → 수정안 PR → 로컬 에뮬레이터 검증 → 사용자의 별도 승인 → 실 프로젝트 변경** 순서로 사용한다.

## 2. Claude Code에 Firebase MCP 연결하기

Firebase 공식 문서의 **두 방식 중 하나만** 선택한다.

### 선택 A — 공식 Claude Code Firebase 플러그인 (권장)

CLI 터미널에서 **검증된 공식 marketplace**만 사용한다.

```bash
claude plugin marketplace add firebase/firebase-tools
claude plugin install firebase@firebase
claude plugin marketplace list
```

설치 후 Claude Code를 재시작/재연결하고 Firebase 관련 MCP 도구가 보이는지 확인. 프로젝트가 `dajeongrok-a5f49`인지 **도구 반환값을 통해 대조**. Claude가 이미 같은 Firebase MCP를 플러그인으로 연동했다면 중복 등록하지 않음.

### 선택 B — 수동 MCP (선택 A가 지원되지 않을 때)

```bash
claude mcp add firebase npx -- -y firebase-tools@latest mcp
claude mcp list
```

공식 지침: https://firebase.google.com/docs/ai-assistance/mcp-server
AI 작업 가이드: https://firebase.google.com/docs/ai-assistance/build-with-ai

**보안:** MCP 서버 자체는 로컬이라도 일부 Firestore 명령은 원격 프로젝트로 연결된다. 공유 저장소의 제3자 MCP 설정 파일에 credential·OAuth 토큰·service-account JSON을 넣지 말 것. 최신 `firebase-tools` 버전과 권한을 확인하고, 라이브 쓰기 전에 도구 목록·요청할 작업·영향 범위를 출력한다.

## 3. Firebase 콘솔에서 일단 확인할 것 (새로 만드는 작업 아님)

- 프로젝트 ID **`dajeongrok-a5f49`**가 맞는지 / 동일한 이름의 다른 Google Cloud 프로젝트와 혼동 없는지.
- **요금제 Spark/Blaze**와 Google Cloud 결제 연결 여부. **Cloud Functions for Firebase를 실제 배포하려면 Blaze가 필요**하므로 사용자의 명시적 승인 전 유료 요금제로 변경·Functions 배포 금지. 예산 알림 및 Cloud Run 함수 비용 상한을 먼저 검토.
- **웹 앱 등록 여부**: `dajeongrok` Web app 등록이 없으면 등록 필요성을 리포트. 웹 SDK `apiKey/authDomain/projectId/appId`는 일반적으로 클라이언트 구성 식별값이며 **권한 비밀키가 아니다**. 다만 불필요한 실제 config/도메인을 공개하지 않고, `.env.example`와 `.env.local` 관리 규칙에 맞게 구성. 서버 API 비밀키·mTLS·HMAC·서비스계정은 절대 `VITE_` 환경변수에 넣지 않음.
- Cloud Firestore `(default)` DB 존재 여부·**Native/Standard**·리전. 아직 없으면 **`asia-northeast3` (서울) 지역을 우선 고려하지만 개인정보/요금/프로젝트 요건과 결제 확인 후 사용자 승인 받아 생성**. **Firestore DB 생성 후 리전 변경 불가**, 절대 임의 us-central1 등으로 생성 금지.
- Firebase Authentication **사용 설정/실제 로그인 공급자** 상태. 다정록의 목표는 Toss 비게임 **인증코드의 서버 mTLS 교환**을 검증한 이후 `Firebase Custom Token`으로 로그인, 클라이언트 임의 익명 Firebase 가입이나 이메일/비밀번호 계정 생성은 대체안 아님.
- Firestore 규칙·색인·기존 데이터 존재 여부(초기 상태가 빈 프로젝트인지 반드시 확인). **기존 rules를 init/deploy로 덮어쓰기 전에 export/현재 규칙 검토**.
- **Cloud Functions/Cloud Run/Secret Manager/Firestore/Storage**가 미설정이면 우선 보고서에 `NOT_CONFIGURED` 기록. 독립 외부 서버를 이용할지 Cloud Functions를 쓸지는 Toss mTLS와 비용 제약을 확인한 뒤 선택.
- 앱인토스 실제 등록 앱/도메인·허용 origin 및 Toss 실 인증코드 SDK 함수 지원 여부. Firebase 프로젝트와 토스 콘솔 사이의 프로젝트 ID 자동 연동은 **없음**.

## 4. 로컬 에뮬레이터를 먼저 구축할 것

`firebase.json`/`.firebaserc`/기존 `backend/firebase/firestore.rules`가 있는지 확인. `firebase init`은 기존 `firebase.json`의 설정을 덮어쓸 수 있으니 무심코 실행 금지. React/Vite/앱인토스 빌드 구성 변경·Hosting 자동 활성화 금지.

- 테스트 전용 **`demo-dajeongrok-local`** Emulator project ID를 사용해 실제 `dajeongrok-a5f49`와 분리. 보안 규칙은 기존 `backend/firebase/firestore.rules`를 기준으로 코드/계약 차이를 먼저 확인.
- Firebase Auth + Cloud Firestore Emulator 설정을 만들고, 가짜 테스트 사용자 **A/B**와 UID로 `signInWithCustomToken` 흐름을 재현. Emulator 토큰은 **실 Toss 사용자를 인증한 것이 아님**, 테스트에서도 사실대로 표시.
- 최소 `@firebase/rules-unit-testing` 기반 Rules integration tests: `users/{uid}/entries` GET/LIST/CREATE/UPDATE/DELETE, `reflections` 연결·parent deleted, `preferences`, `artworkSeen`, `ideas`, `monthlySnapshots`. A가 B를 읽거나 바꾸거나 **컬렉션 그룹 쿼리**하면 거부. 익명/미인증 접근 거부, 동일 owner의 정상 작업 허용.
- **기존 코드의 검증 대상 차이**: `src/data/access/contract.ts`의 `UserPreferences.reducedMotion`과 기존 Rules 초안의 `reduceMotion` 키 이름 불일치; 회고 1:N 계약 vs 기존 Rules 초안의 `entries.reflections` 내장 배열; 아직 `monthlySnapshots` 등 경로 보호가 Rules에 없음. **사용자/원본 데이터 정책에 맞게 단일 canonical 스키마 정한 뒤 계약·Rules·adapter·migration 테스트 동시 수정**, 테스트 실패를 회피하려고 Rules를 `allow read, write: if true`로 열지 않는다.
- Server-side validation: `entryDate`가 서비스의 오늘/어제 규칙인지, text size, last day deletion, entryId stable, ownerId, createdAt 불변, revision optimistic concurrency, query pagination/indices. client Rules만으로 검증하기 어려운 정책은 **신뢰된 서버의 유효성 검사나 트랜잭션**으로 보강.
- 클라우드 연결 없이 새로 만든 어댑터를 `DiaryRepository` contract tests에 연결. Toss Auth PoC가 성공하기 전 실제 앱 화면은 안전한 demo/QA mode와 분리.
- Claude 작업의 결과: `firebase.json`(에뮬레이터만 우선), Rules/indexes/config + 자동 테스트 + `docs/backend/firebase-project-status.md` (프로젝트 상태/사실 및 증거) + `docs/backend/firebase-setup-and-approval-gates.md`.
- 로컬 테스트가 완료되기 전 production Firestore rules/indexes/functions/host/storage로 **아무것도 배포하지 않음**.

## 5. 다정록의 안전한 실제 Firebase Auth 흐름

```text
Toss 앱인토스 WebView
  └─ 공식 SDK 비게임 익명 인증 코드 발급 (일회성; 실제 지원 확인)
      └─ 자체 HTTPS 인증 브리지 (서버만 mTLS 보유)
          └─ Toss 서버에 코드 검증/교환
              └─ 서버 검증 Toss subject → HMAC(appID+subject) canonical UID
                  └─ Firebase Admin SDK createCustomToken(UID)
                      └─ WebView signInWithCustomToken()
                          └─ Firebase ID token → Firestore Security Rules: auth.uid == owner UID
                              └─ DiaryRepository(FirestoreAdapter) → React 화면
```

- 토스 서버가 검증하지 않은 사용자 ID/anonymous key를 Firebase 토큰 발급 근거로 사용하지 않음.
- **Firebase Admin SDK는 Rules 우회 가능**하므로 서버 side 조회/수정에서 다시 owner validation 및 최소 권한 서비스 계정. 가능하면 Google 관리 런타임의 Application Default Credentials/관리 ID 사용, JSON service account 키 파일 신규 생성은 불가피한 경우만 보안 승인.
- 서버 mTLS 비밀키·HMAC secret·관리자 키는 Secret Manager 또는 동급 보안 저장소, 재시작/회전/폐기 정책. 실제 credential을 Claude Code 대화나 MCP 응답/로그에 출력하거나 원본 git에 commit하지 말 것.
- **Cloud Functions 2세대**로 인증 브리지를 호스팅할지는 별도 비용/Blaze/인증서 mTLS 지원/운영상 제약 검증 후 결정. Functions가 안 된다고 Firebase 자체를 폐기할 필요는 없음; 별도 서버에서 Firebase Admin custom token 발급 가능.
- Session, Token expiry, Logout, Toss 앱 전환, 기기 변경, 단말 앱 재설치와 user 데이터 재동기화, user deletion 등 모두 테스트. 인증 실패 시 실제 DB write/성공 모션 없음.
- 사용자별 일기·회고·설정·도감 작품 메타/스냅샷 검증 완료 후에만 QA 데이터를 실제 Firebase에 쓰고, **그때도 사용자 승인된 특정 범위에서만** 테스트 계정을 사용. 실제 일기 본문은 테스트에서 금지.

## 6. 읽기 비용과 저장 구조 — 현재 프로덕트 기준

- 최소 `users/{uid}/entries/{entryId}` + 독립 `reflections` + `preferences/current` + `artworkSeen/{artworkKey}` + `months/{YYYY-MM}` 메타/스냅샷. 정확한 document layout과 index는 메서드/Firestore 쿼리 설계·Rules 가능성 검수 후 확정.
- `DiaryRepository` 인터페이스를 유지해 Firestore → PostgreSQL/Supabase 이전 시 UI/글자 엔진을 재개발하지 않도록 한다. UID/entryUUID/revision/entryDate/artworkKey/rendererVersion/glyph-source 규칙 보존.
- 홈/달력은 월 기록 캐시를 공유, 도감 2열은 월별 경량 메타 및 유효한 정적 썸네일만 lazy. 실제 원문/Canvas는 월 상세 클릭 시 필요할 때만. 아카이브 목록은 cursor 30개, 검색 범위 명시. 비용/egress 및 보안 로그는 원문 없이 집계.
- 실제 정식 `targetDays`를 최초 달성했을 때만 `milestone` 스냅샷; 월 귀속 작성 가능 기간 종료 후 `final` (변경분에 한해). 편집·삭제 후 파생 캐시는 즉시 무효화하고 이전 글자가 다시 나타나지 않게 한다. **12월 `targetDays:null`을 연구용 15일에 맞춰 변경 금지.**

## 7. Claude가 제출할 체크리스트와 결과 증거

| 단계 | 결과 상태 조건 |
|---|---|
| 프로젝트 읽기 연결 | `firebase projects:list` + MCP project-ID 대조 (실제 반환 확인) |
| 서비스 현황 조사 | 요금제/Auth/Firestore/DB 지역/Web App/Rules/Storage/Functions를 `EXISTS/MISSING/UNKNOWN`으로 명시 |
| 개발 환경 | MCP/plugin 연결 + Emulator Auth/Firestore, production과 완전히 분리 |
| 보안 | A/B 격리, write/delete/revision, parent reflection, Rules 실패 케이스 테스트 |
| 실제 UI data adapter | 3단계 제품 전체 플로우와 저장 실패/삭제 후 그래픽 캐시 갱신 |
| Toss 인증 PoC | 실제 Toss 일회성 코드+mTLS 서버 교환 증거가 없으면 `BLOCKED` |
| 실제 Firebase 반영 | **사용자 별도 승인이 있어야만** 배포. 변경 전후 config diff와 rollback 계획 |
| 최종 검수 | Unit/E2E/Emulator/Android·iOS QR 각각 독립 PASS/FAIL/BLOCKED/NOT_RUN |

**모든 단계에서 실 사용자 개인정보·인증서·서비스계정·Firebase 로그인 토큰을 파일/PR/로그/스크린샷에 남기지 않음.** Firebase Web app config와 서버 private credentials를 혼동하지 말 것.

## 8. 공식 근거 (구현 당일 버전 재확인)

- Firebase MCP/Claude 플러그인: https://firebase.google.com/docs/ai-assistance/mcp-server
- Firebase CLI, project alias, config collision: https://firebase.google.com/docs/cli
- Firestore 리전·불변성: https://firebase.google.com/docs/firestore/locations
- Firebase Emulator: https://firebase.google.com/docs/emulator-suite/install_and_configure
- Auth Emulator custom tokens: https://firebase.google.com/docs/emulator-suite/connect_auth
- Firebase custom tokens: https://firebase.google.com/docs/auth/admin/create-custom-tokens
- Firebase Cloud Functions 리전·Blaze 요금제: https://firebase.google.com/docs/functions/locations , https://firebase.google.com/docs/functions/faq-and-troubleshooting
- Toss 인증 통합 기존 명세: `docs/spec/42_Portable_Data_Repository_and_Toss_Auth_Verification_v0.1.md`.
