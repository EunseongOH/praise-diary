# 실제 Firestore 생성, Rules 배포, 휴지통·탈퇴 (2026-12-04)

기준: PR #30(`feat/real-firebase-toss-integration-20261202`) 위의 `feat/firebase-live-db-trash-20261204`. 명세 46~49, 프롬프트 53, 사용자 일괄 승인(2026-12-04).

상태 표기: `PASS` 실행해서 확인 · `FAIL` 실패 · `BLOCKED` 외부 조건이나 승인 필요 · `NOT_RUN` 실행하지 않음

**실제 프로젝트에서 한 일과 에뮬레이터에서만 확인한 일을 나눠 적는다.** 실제 DB에는 어떤 문서도 쓰지 않았다. 테스트는 가상 사용자와 가상 일기만 썼다.

## 1. 실제 프로젝트 `dajeongrok-a5f49`에서 한 일

| 작업 | 결과 | 확인 |
|---|---|---|
| 사전 확인 | `PASS` | 프로젝트 ID 일치, DB 없음, 서울 리전 사용 가능, CLI 15.37.0 옵션 일치, 결제 연결됨 |
| Firestore API 켜기 | `PASS` | Service Usage에서 `ENABLED` |
| `(default)` DB 생성 | `PASS` | 다시 읽은 값: `asia-northeast3`, `FIRESTORE_NATIVE`, `STANDARD`, 삭제 방지 `ENABLED`, PITR `DISABLED` |
| Rules 배포 | `PASS` | 배포 전 규칙 없음(기본 거부). 배포된 ruleset 원문이 저장소 파일과 같음 |
| 색인·색인 제외 배포 | `PASS` | 배포 전 색인 없음. 복합 색인 2개, 색인 제외 12개가 저장소와 같음 |
| Web App 등록 | `PASS` | 기존 앱 없음 → `dajeongrok` 1개. 설정값은 Git 제외 파일 `.env.firebase.local`에만 저장, 채팅·로그에 출력하지 않음 |
| Firebase Authentication | `BLOCKED` | 초기화되지 않음(`CONFIGURATION_NOT_FOUND`). 아래 §5 |
| 그 밖의 API | 켜지 않음 | Functions, Run, Build, Artifact Registry, Secret Manager, IAM Credentials 모두 꺼짐 |

## 2. 코드 변경

| 영역 | 내용 | 파일 |
|---|---|---|
| 7일 휴지통 | 삭제하면 `trash/{id}`로 옮김(마음은 남음). 목록, 복원(원래 날짜·본문·마음, `revision` 올림), 바로 파기. 만료 항목은 계정·휴지통을 읽을 때 마음과 함께 파기 | `backend/drafts/draft-api.mjs` |
| 전체 삭제 | 휴지통도 함께 삭제 | 같음 |
| 요청 제한 | `diaryApi` 계정별 분당 120회, `tossAuth` 인스턴스당 분당 300회 | `backend/drafts/draft-api.mjs`, `backend/functions/index.mjs` |
| Rules | 일기·색인을 클라이언트가 직접 지울 수 없음(휴지통 우회 차단). 마음은 색인 개수와 함께만 삭제. 쓰지 않는 `ideas`, `artworkCatalog` 경로 닫음. `trash`는 기본 거부 | `backend/firebase/firestore.rules` |
| 색인 | 휴지통의 본문·제목·질문 색인 제외 | `backend/firebase/firestore.indexes.json` |
| 앱 | 설정 > 기록 관리 > 최근 삭제한 기록(남은 기간, 되살리기, 바로 지우기). 삭제 확인·완료 문구에 7일 보관 안내. 탈퇴하기(2단계 확인 → 서버 파기 → '탈퇴했어요' 화면) | `src/screens/TrashScreen.tsx`, `src/screens/App.tsx`, `src/content/copy.ts`, `src/data/connectBackend.ts` |
| 데모(`sessionStorage`) | 바뀌지 않음. 삭제는 기존처럼 즉시 삭제이고 휴지통·탈퇴 메뉴가 없음 | |

## 3. 테스트 (로컬 Windows, Node 22.15, Firebase 에뮬레이터 `demo-dajeongrok-local`)

| 명령 | 결과 |
|---|---|
| `npm run check` (빌드, 단위 테스트, `check:secrets` 포함) | **PASS** |
| `npm run test:firebase` | **PASS** 57/57 (새 TRASH-01/02/03, RATE-01, Rules 변경 반영) |
| `npm run test:draft-sync` | **PASS** 29/29 (REAL-01에 휴지통 화면, 새 REAL-07 탈퇴) |
| `npm run test:e2e` | **PASS** 103/103 |
| `npm run test:auth` | **PASS** 37/37 |
| `npm run test:ait` | **PASS** |
| `npm run test:real:failclosed` | **PASS** |
| `npm run bundle:ait:review` + 눈꽃 스모크 + `npm run test:entry:e2e` | **PASS** (2/2) |
| `npm run check:secrets` | **PASS** 402개 파일 |
| 함수 진입점 로드(`firebase-functions` 7.4.0) | **PASS**: 두 함수 서울, 비밀값은 `tossAuth`만 |
| 토스 실기기, 실제 로그인·저장 | `BLOCKED` |
| 화면 낭독기, 실기기 글자 크기·키보드 | `NOT_RUN` |

검수 중 확인한 테스트 순서 문제: `test:e2e`는 일반 빌드의 `dist/`를 쓰고 `test:entry:e2e`는 `bundle:ait:review`가 만든 `dist/`를 쓴다. 순서를 바꿔 돌리면 각각 실패한다(60개, 2개). CI 순서(일반 빌드 → E2E → 앱인토스 번들 → 첫 방문 E2E)대로 다시 실행해 모두 통과했다. 같은 이유로 브라우저 동기화 테스트 서버와 공용 API 테스트는 요청 제한을 끄고, 제한은 RATE-01에서 따로 검사한다.

## 4. 검수 항목별 결과

| # | 항목 | 결과 | 근거 |
|---|---|---|---|
| 1 | 기존 CI·E2E 회귀 | 로컬 `PASS` | §3 |
| 2 | Auth·Firestore 에뮬레이터 | `PASS` | `test:firebase`, `test:draft-sync` |
| 3 | 두 계정 격리 | 에뮬레이터 `PASS` | Rules 테스트, DEL-01(B는 A의 휴지통을 보거나 복원·파기할 수 없음), REAL-04, REAL-07, DD-20 |
| 4 | 한 계정 두 기기 동기화 | 에뮬레이터 `PASS` | DD-02/14, REAL-03, INTRO-07 |
| 5 | 저장 중 네트워크 오류·중복 저장 | 에뮬레이터 `PASS` | DD-05/13/17/18 |
| 6 | 앱 완전 종료 후 복구 | 에뮬레이터 `PASS` / 실제 `BLOCKED` | REAL-01 |
| 7 | 월말 마감, 00~04시 경계 | 에뮬레이터 `PASS` | CLOSE-A, DD-10/11/19, DATEWIN-17/18 |
| 8 | 수정·삭제 후 작품 정합성 | 에뮬레이터 `PASS` | FREEZE-08/10, 작품 입력 테스트, TRASH-UI |
| 9 | 전체 삭제·탈퇴 파기 | 에뮬레이터 `PASS` | DEL-02(휴지통 포함), DEL-03, REAL-04, REAL-07 |
| 10 | 320·390·430px, 접근성 | 휴지통 화면 `PASS`(가로 스크롤 없음, 버튼 44px 이상), 기존 화면은 E2E | 화면 낭독기·실기기 `NOT_RUN` |
| 11 | mTLS·비밀값 유출 | `PASS` | `check:secrets`, `test:auth`. 인증서·키 파일은 열지 않음 |
| 12 | 앱인토스 빌드 | `PASS` | `bundle:ait:review`, 눈꽃 스모크, `test:entry:e2e`. 새 `.ait` 업로드는 하지 않음 |
| - | 실제 토스 로그인 → 실제 Firestore 저장·복원 | `BLOCKED` | Auth 초기화, Secret 등록, 함수 배포 필요 |

## 5. 배포 전에 남은 일

**승인 필요(이번 범위 밖, 실행하지 않음)**
1. **Firebase Authentication 시작하기**(콘솔 > Authentication > 시작하기). 로그인 제공업체는 하나도 켜지 않는다. 지금 상태로는 custom token 로그인이 `CONFIGURATION_NOT_FOUND`로 실패한다. Identity Platform으로 업그레이드하지 않는다.
2. Secret Manager에 `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`, `AUTH_UID_PEPPER` 등록(사용자가 직접). Secret Manager API 활성화 포함.
3. 함수 배포: `firebase deploy --only functions:dajeongrok --project dajeongrok-a5f49`. Cloud Functions, Cloud Run, Cloud Build, Artifact Registry API가 켜진다. 실행 서비스 계정에 자기 자신에 대한 Service Account Token Creator(`signBlob`) 권한 필요.
4. `ALLOWED_ORIGINS`: 토스 WebView의 실제 출처를 실기기에서 확인한 뒤 정한다.
5. 함수 주소를 `VITE_AUTH_EXCHANGE_URL`, `VITE_DIARY_API_URL`로 넣어 실제 빌드를 만들고, 새 비공개 `.ait` 업로드(별도 승인).
6. 휴지통 만료 항목 TTL 정책(`trash.purgeAt`) 또는 예약 작업. 지금은 사용자가 앱을 다시 열 때 지워진다.

**출시 전 미구현·미정**
- 약관·개인정보 동의 화면과 버전 기록. **동의 없이 실제 일기를 저장하는 출시는 불가.**
- 탈퇴 후 재가입 확인 화면(지금은 다시 로그인하면 빈 계정으로 가입됨). 토스 연결 끊기 콜백 처리.
- 월별 나눠 불러오기. 앱을 열 때마다 모든 일기와 마음을 읽는다(아래 비용).
- 그래픽 제안 저장(서버 미연결 안내 유지), 초안·세션 TTL.

## 6. 비용과 사용량 보호

서울 리전의 정확한 단가는 공식 가격 페이지 본문을 받지 못해 **확인하지 못했다.** 아래는 무료 한도(하루 읽기 5만, 쓰기 2만, 삭제 2만, 저장 1GiB, DB 1개만 해당) 기준이다.

| 동작 | 대략의 사용량 |
|---|---|
| 앱 열기 1회 | 읽기 ≈ 일기 수 + 마음 수 + 7 |
| 일기 1편 저장 | 쓰기 ≈ 6 + 자동 저장 횟수(5초에 최대 1회) |
| 삭제·복원·파기 | 각각 쓰기·삭제 2~4 + 마음 수 |

예: 하루 100명이 일기 30편, 마음 5개를 가진 채 두 번 열고 한 편씩 쓰면 읽기 약 8,400, 쓰기 약 1,700으로 무료 한도 안이다. 1,000명이 300편씩 가지면 읽기가 하루 70만을 넘으므로, 그 전에 월별 불러오기가 필요하다.

보호 장치: 계정별 분당 120회, 로그인 분당 1,500회 상한, 함수 인스턴스 상한(5, 10), 요청마다 10~15초 시간 제한, 초안 쓰기 5초 간격, 실제 DB 테스트 데이터 0건. **예산 알림은 CLI로 확인할 수 없었다.** Google Cloud 콘솔 > 결제 > 예산 및 알림에서 월 1만 원 정도의 예산과 50·90·100% 알림을 권장한다(알림은 사용을 자동으로 멈추지 않는다).
