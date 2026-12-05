# 실서버 연결 승인 요청서 (2026-12-05)

이 문서는 실제 Firebase 프로젝트를 바꾸는 작업을 **한 번에 승인받기 위한 목록**이다. 아래 작업은 아직 하나도 실행하지 않았다. 승인 범위는 항목 번호로 나눠 받을 수 있다.

- 대상 프로젝트: `dajeongrok-a5f49` 하나만. 다른 프로젝트를 만들거나 연결하지 않는다.
- 목적: 비공개 토스 QR 테스트에서 가상 일기를 저장하고, 앱을 완전히 닫았다 열어도 다시 불러오는지 확인한다.
- 기준 코드: 브랜치 `feat/firebase-live-readiness-20261205`

## 0. 사전 검증 (읽기만, 2026-12-05)

| 항목 | 상태 |
|---|---|
| 로그인 계정 | Firebase CLI 계정이 프로젝트 소유자(owner) |
| 결제 | Blaze, 결제 사용 중 |
| Firestore | `(default)`, `asia-northeast3`, Standard, 삭제 보호 켜짐 |
| Firestore Rules | 배포된 규칙과 저장소의 `firestore.rules`가 같음 |
| 색인 | 복합 색인 2개 READY. `trash.purgeAt` 컬렉션 그룹 색인은 아직 없음 |
| TTL | 없음 |
| Firebase Authentication | 2026-12-05 시작 안 됨 → **2026-12-06 사용자가 콘솔에서 시작함.** 확인(읽기만): 설정 200, `subtype: FIREBASE_AUTH`(Identity Platform 아님), 이메일·전화·익명·외부 제공업체 모두 꺼짐, 사용자 0명 |
| 켜진 API | firestore, identitytoolkit, securetoken, firebaserules, pubsub, logging 등 |
| 꺼진 API | cloudfunctions, run, cloudbuild, artifactregistry, cloudscheduler, secretmanager, iamcredentials |
| 서비스 계정 | `firebase-adminsdk-*`만 있다. 역할: sdkAdminServiceAgent, firebaseauth.admin, serviceAccountTokenCreator |
| 예산 알림 | 확인하지 못함(Budget API가 CLI 쪽 프로젝트에서 꺼져 있음). 콘솔에서 확인 필요 |
| 코드 검수 | `npm run test:firebase` 등 로컬 검수 결과는 PR 본문과 QA 문서 참고 |

## 1. 실행할 작업과 순서

| # | 작업 | 누가 | 명령 / 화면 | 바뀌는 것 |
|---|---|---|---|---|
| 1 | ~~Firebase Authentication 시작하기~~ **완료(2026-12-06)** | **사용자**(콘솔에서 한 번 클릭) | 콘솔 > Authentication > 시작하기. **로그인 제공업체는 하나도 켜지 않는다** | Auth 설정 생성. 커스텀 토큰 로그인은 제공업체 없이 동작 |
| 2 | API 켜기 | Claude | `gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com eventarc.googleapis.com --project dajeongrok-a5f49` | API 8개 |
| 3 | 함수 전용 서비스 계정 | Claude | `gcloud iam service-accounts create dajeongrok-functions` → 역할 부여(아래 §2) | 계정 1개, 역할 3개 |
| 4 | 비밀값 3개 등록 | **사용자** 본인 PC에서 | `npx firebase-tools@15.37.0 functions:secrets:set TOSS_MTLS_CERT --data-file <파일> --project dajeongrok-a5f49` (KEY, PEPPER도 같은 방법) | 비밀 3개, 각 버전 1개 |
| 5 | 색인 배포 | Claude | `npx firebase-tools@15.37.0 deploy --only firestore:indexes --project dajeongrok-a5f49` | `trash.purgeAt` 컬렉션 그룹 색인 추가, 본문 필드 색인 제외 유지. 기존 복합 색인 2개 유지 |
| 6 | 함수 3개 배포 | Claude | `backend/.env.dajeongrok-a5f49`에 `ALLOWED_ORIGINS=https://dajeongrok.private-apps.tossmini.com` 작성(비밀 아님) 후 `npx firebase-tools@15.37.0 deploy --only functions:dajeongrok --project dajeongrok-a5f49` | `tossAuth`, `diaryApi`, `dailyCleanup`(서울). Cloud Scheduler 작업 1개가 함께 생김 |
| 7 | 테스트용 `.ait` 빌드·업로드 | Claude(CI 빌드) | 커밋된 코드로 Linux CI에서 `VITE_BACKEND=firebase VITE_LIVE_TEST=1`과 공개 웹 설정, 함수 주소로 빌드 → 새 비공개 업로드 | 새 deploymentId. **PR #28의 deploymentId와 .ait는 그대로** |
| 8 | 실서버 검수 | 사용자 + Claude | 토스 QR로 가상 계정 2개, 가상 일기만 | 테스트 계정의 가상 데이터 |

**진행 상황(2026-12-06)**: 1~7 완료, 8은 기기 없이 할 수 있는 것만 완료. 자세한 결과는 `docs/qa/firebase-live-readiness-2026-12-05.md` §10.

**하지 않는 것**: `firebase deploy` 전체 실행, Rules 변경, TTL 정책, 로그인 제공업체 켜기, 최소 인스턴스, 기존 Firestore DB·색인·Auth 사용자 삭제, 공개 출시, 검토 요청, main 병합.

## 2. IAM (최소 권한)

함수는 기본 Compute 계정(프로젝트 편집자 권한)이 아니라 전용 계정 `dajeongrok-functions@dajeongrok-a5f49.iam.gserviceaccount.com`으로 실행한다(코드에 지정함).

| 역할 | 범위 | 이유 |
|---|---|---|
| `roles/datastore.user` | 프로젝트 | Firestore 읽기·쓰기 |
| `roles/firebaseauth.admin` | 프로젝트 | 탈퇴 시 Auth 사용자 삭제 |
| `roles/iam.serviceAccountTokenCreator` | **자기 자신에게만** | 키 파일 없이 커스텀 토큰 서명(signBlob) |
| `roles/secretmanager.secretAccessor` | 비밀 3개에만 | 배포가 자동으로 부여 |

배포하는 사람(소유자 계정)에게는 이 계정을 쓸 권한(`iam.serviceAccountUser`)이 이미 있다.

## 3. 비밀값

- 세 값은 **사용자가 자기 PC에서 직접** 등록한다. 채팅, PR, 로그, `VITE_` 변수, `.ait`에 넣지 않는다. Claude는 파일을 열거나 경로를 적지 않는다.
- `AUTH_UID_PEPPER`
  - 32바이트 이상 무작위 값이다. 예: `node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" > pepper.txt`로 만든 뒤 등록하고, 등록 후 파일을 지운다.
  - **바꾸면 모든 사용자의 ID가 바뀌어 기록에 접근할 수 없다.** 교체하지 않는다. 오프라인 비밀번호 관리자에 백업한다.
  - Secret Manager에서는 버전을 '파기'하지 말고 필요하면 '사용 중지'만 한다.
- 인증서와 개인키: 토스 콘솔에서 받은 파일을 `--data-file`로 등록한다. 만료일은 `[운영자 확인]`이다. 교체할 때는 새 버전을 추가한 뒤 함수를 다시 배포한다.

## 4. 예상 비용

비공개 테스트(사용자 2~3명, 가상 일기 수십 개) 기준으로는 아래 무료 사용량 안에 들 것으로 **예상**한다. 무료라고 확정하지 않는다. 실제 금액은 예산 알림과 청구서로 확인한다.

| 서비스 | 무료 사용량(공식 가격 페이지) | 이번에 늘어나는 것 |
|---|---|---|
| Firestore | 하루 읽기 5만, 쓰기 2만, 삭제 2만, 저장 1GiB | 앱 시작 약 7회 읽기, 로그인 1회 읽기, 정리 작업 하루 1회 |
| Cloud Run functions | 월 요청 200만, vCPU-초 24만, GiB-초 45만(us-central1 기준) | 최소 인스턴스 0이라 쉬는 동안 0 |
| Cloud Scheduler | 결제 계정당 작업 3개 | 1개 |
| Secret Manager | 활성 버전 6개, 접근 1만 회 | 버전 3개, 함수가 켜질 때마다 접근 |
| Cloud Build, Artifact Registry | 빌드 시간과 이미지 저장에 소액 과금 가능 | 배포할 때마다 |

**비용이 늘 수 있는 경우**: 요청이 폭주할 때(최대 인스턴스 `tossAuth` 5개, `diaryApi` 10개, `dailyCleanup` 1개로 제한), 검색·도감을 자주 열 때(전체 읽기), 재배포를 반복할 때(빌드). **예산 알림을 먼저 설정할 것을 권장한다**(예: 월 1만 원, 50·90·100%). 알림은 사용을 멈추지 않는다.

## 5. 실서버 테스트 데이터
- 테스트 담당자의 토스 계정 2개, 가상의 일기만 쓴다. 실제 사용자에게 공개하지 않는다(비공개 QR).
- 빌드 화면 위에 '비공개 테스트 · 가상의 일기만 입력해 주세요'가 보인다.
- 끝나면 앱의 '탈퇴하기'로 지운다. 탈퇴 사유 기록은 보존 기한 뒤 정리 작업이 지운다. 바로 지워야 하면 별도 승인을 받아 `withdrawalEvents`의 해당 문서를 지운다.

## 6. 되돌리기

| 작업 | 되돌리는 방법 |
|---|---|
| 함수 | `npx firebase-tools@15.37.0 functions:delete tossAuth diaryApi dailyCleanup --region asia-northeast3 --project dajeongrok-a5f49`(스케줄 작업도 함께 삭제) |
| 비밀값 | 버전 사용 중지. 비밀 삭제는 PEPPER 백업을 확인한 뒤에만 |
| 서비스 계정 | 역할 제거 후 계정 사용 중지 |
| API | `gcloud services disable …`(함수를 먼저 지운 뒤) |
| 색인 | 추가된 색인은 남아도 비용이 거의 없다. 필요하면 콘솔에서 삭제 |
| Auth 시작 | 되돌릴 필요 없음(제공업체 없음). 테스트 사용자는 탈퇴로 삭제됨 |
| `.ait` | 비공개 업로드는 공개되지 않는다. 출시·검토 요청을 하지 않는다 |

## 7. 승인 뒤 확인할 것 (실서버, BLOCKED 상태)
- 인증
  - 토스 QR에서 로그인 → 같은 계정으로 다시 들어오기
  - 두 계정 데이터 분리
  - 외부 브라우저에서 접근 거부
  - 탈퇴 뒤 이전 토큰 거부
- 저장
  - 첫 안내 → 저장 → 앱 완전 종료 → 재실행 → 복원
  - 다른 기기 동기화
  - 초안 12시간
  - 네트워크 오류
- 작품: 눈꽃 성장, 그래픽·달력 홈, 도감, 꺼내보기
- 개인정보: 탈퇴 사유·이력, 데이터와 Auth 사용자 삭제, 재가입 시 빈 계정
- 비용
  - Firestore 읽기·쓰기 수, 함수 호출 수, 429 비율
  - 정리 작업 처리 건수
  - 로그에 개인정보가 없는지

출처: [Firestore 가격](https://cloud.google.com/firestore/pricing), [Cloud Run 가격](https://cloud.google.com/run/pricing), [Cloud Scheduler 가격](https://cloud.google.com/scheduler/pricing), [Secret Manager 가격](https://cloud.google.com/secret-manager/pricing)
