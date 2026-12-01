# 토스 mTLS 인증과 Secret Manager 설정

**코드와 로컬 테스트만 준비했다. 실제 토스 API 호출, Secret Manager 등록, 서버 배포는 하지 않았다.**

## 인증 흐름

1. 앱이 `User.createAnonymousKeyAuthCode()`에서 받은 `code`를 우리 서버로 보낸다.
2. 서버가 mTLS로 토스에 코드 교환을 요청한다(`toss-mtls-exchange.mjs`).
3. 토스가 확인한 `anonKey`를 HMAC으로 바꿔 내부 UID를 만든다. `anonKey`는 앱에 보내거나 저장하지 않는다.
4. 서버가 Firebase custom token을 발급한다(`auth-service.mjs`).
5. 앱이 `signInWithCustomToken`으로 로그인한다. 이후 서버 API는 Firebase **ID token**을 확인한다.

앱이 보낸 사용자 ID나 `getAnonymousKey()` 값은 로그인 증명으로 쓰지 않는다.

## 토스 교환 API

2026-12-01에 [사용자 식별 키](https://developers-apps-in-toss.toss.im/api/user-key), [서버 API 연동](https://developers-apps-in-toss.toss.im/documentation/integration/server-api), [인증 코드 안내](https://developers-apps-in-toss.toss.im/guide/authentication/anonymous-key-auth-code.md) 원문을 확인했다.

| 토스 응답 | 처리 | 앱이 받는 응답 |
|---|---|---|
| HTTP 200, `SUCCESS`, `success.anonKey` 있음 | 로그인 진행 | 200 |
| HTTP 200, `FAIL`, `4011`(만료·재사용·잘못된 코드) | 새 코드 필요 | 401 `verification_failed` |
| HTTP 200, `FAIL`, `4095`(호출 한도) | 안내된 시간만큼 대기 | 429 `rate_limited`, 시간이 있으면 `Retry-After` |
| 그 밖의 응답, 연결 실패, 5초 초과 | 로그인 실패 | 503 `verification_unavailable` |

- 코드는 300초 동안 한 번만 쓸 수 있다. 시간이 초과돼도 이미 사용됐을 수 있으므로 **서버가 같은 코드로 다시 요청하지 않는다.** 앱이 새 코드를 받아야 한다.
- 토스가 403 등으로 mTLS를 거부할 때의 응답, 테스트용 서버, 기기가 달라져도 `anonKey`가 같은지, 연결 해제 알림은 **문서에 없다.** 실제 환경에서 확인해야 한다.
- 문서에 나온 SDK 3.1.0 이상의 출처 형식을 적용하면 `https://dajeongrok.apps.tossmini.com`(운영)과 `https://dajeongrok.private-apps.tossmini.com`(QR 테스트)이다. 실제 출처와 같은지 QR 테스트에서 확인한다.

## 서버 환경변수

| 이름 | 내용 | 보관 위치 |
|---|---|---|
| `TOSS_MTLS_CERT` | 인증서 PEM 전체 | Secret Manager |
| `TOSS_MTLS_PRIVATE_KEY` | 개인키 PEM 전체 | Secret Manager |
| `AUTH_UID_PEPPER` | UID를 만들 때 쓰는 32자 이상의 비밀값 | Secret Manager |
| `AUTH_ALLOWED_ORIGINS` | 허용할 출처. 쉼표로 구분 | 일반 환경변수 |

- 값이 없거나 인증서와 개인키가 맞지 않거나 유효기간이 아니면 **서버가 시작되지 않는다.** 실행 중에 인증서가 만료돼도 로그인을 막는다.
- 오류에는 정해진 코드만 담는다. 인증서, 키, 일회용 코드, 토스 응답은 로그나 응답에 넣지 않는다.
- **`VITE_` 이름으로 만들지 않는다.** Vite가 값을 앱 파일에 넣어 누구나 볼 수 있게 된다.
- **`AUTH_UID_PEPPER`를 바꾸거나 잃으면 모든 사용자의 UID가 달라져 기존 일기에 접근할 수 없다.** 인증서처럼 주기적으로 교체하면 안 된다.

## 로컬 테스트

실제 인증서 없이 실행한다. 인증서는 테스트할 때마다 메모리에서 만들며 파일로 저장하지 않는다.

```bash
npm run test:auth      # mock 토스 mTLS 서버
npm run test:firebase  # mock 토스 + firebase-admin + 에뮬레이터
npm run check:secrets  # 소스와 빌드 결과에서 비밀값 검사
```

에뮬레이터는 서명 없는 토큰도 받는다. 따라서 **실제 토스 인증이나 운영 토큰 서명이 동작한다는 증거는 아니다.**

## 실제 인증서를 등록할 때

> **아래 작업은 단계마다 사용자 승인이 필요하다.** Secret Manager를 쓰려면 프로젝트에 결제 계정을 연결해야 하며 요금이 생길 수 있다. 먼저 현재 요금과 [승인 절차](firebase-setup-and-approval-gates.md)를 확인한다.
>
> 비밀값 파일은 Claude, 채팅, 저장소, CI, 클라우드 동기화 폴더에 넣지 않는다. `type`, `cat`, `Get-Content`로 내용을 화면에 띄우거나, 비밀값을 명령에 직접 적지 않는다.

### 1. 등록 전 확인(로컬, 네트워크 사용 안 함)

저장소 폴더의 PowerShell에서 실행한다. 경로는 직접 입력하고 문서나 채팅에 남기지 않는다.

```powershell
$cert = Read-Host '인증서 파일 경로'; $key = Read-Host '개인키 파일 경로'
node --input-type=module -e "import fs from 'node:fs'; import { createTossMtlsExchange as check } from './backend/auth/toss-mtls-exchange.mjs'; try { check({ cert: fs.readFileSync(process.argv[1], 'utf8'), key: fs.readFileSync(process.argv[2], 'utf8') }); console.log('OK'); } catch (e) { console.log('FAIL', e.code); }" $cert $key
```

| 결과 | 의미 |
|---|---|
| `OK` | 형식과 유효기간이 정상이고, 인증서와 키가 서로 맞음. **토스가 허용한다는 뜻은 아님** |
| `config_missing` | 파일이 비어 있음 |
| `config_invalid` | PEM 형식이 아니거나 파일 순서가 바뀜 |
| `config_mismatch` | 서로 다른 인증서의 파일 |
| `config_expired` | 유효기간이 아님 |
| `ENOENT` 등 | 파일을 읽을 수 없음. 경로를 확인 |

### 2. Secret Manager 등록 [승인 필요]

담당자가 본인 PC에서 직접 실행한다. `--data-file`을 쓰면 파일 내용이 화면에 나오지 않는다.

```powershell
gcloud services enable secretmanager.googleapis.com --project=dajeongrok-a5f49
gcloud secrets create TOSS_MTLS_CERT --project=dajeongrok-a5f49 --replication-policy=user-managed --locations=asia-northeast3 --data-file="$cert"
gcloud secrets create TOSS_MTLS_PRIVATE_KEY --project=dajeongrok-a5f49 --replication-policy=user-managed --locations=asia-northeast3 --data-file="$key"
```

`asia-northeast3`(서울)은 제안이다. 비밀값의 복제 위치는 만든 뒤 바꿀 수 없으므로 먼저 확정한다.

`AUTH_UID_PEPPER`는 암호학적으로 안전한 난수로 **한 번만** 만든다. 등록하기 전에 별도의 안전한 보관 장소와 복구 담당자도 정한다.

### 3. 서버 권한 [승인 필요]

- 인증 서버 전용 서비스 계정을 만들고, 프로젝트 전체가 아니라 **위 비밀값 3개에만** `roles/secretmanager.secretAccessor`를 준다.
- 서비스 계정 JSON 키는 만들지 않는다. IAM Credentials API를 켜고, custom token에 서명할 수 있도록 **자기 자신에 대해서만** `roles/iam.serviceAccountTokenCreator`를 준다.
- 비밀값을 환경변수로 연결할 때는 `latest`가 아니라 **버전 번호**를 지정한다. 인증서와 키는 한 번의 배포에서 함께 바꾼다.
  - Cloud Run: `--set-secrets=TOSS_MTLS_CERT=TOSS_MTLS_CERT:1,...`
  - Functions 2세대: `defineSecret()`으로 선언하고 함수의 `secrets`에 추가
- 호스팅 방식은 아직 정하지 않았다. 배포할 때 사용자·IP별 요청 제한, 예산 알림, 요청 본문을 남기지 않는 로그 설정도 함께 준비한다.

### 4. 실제 확인 [승인 필요]

1. 일기를 저장하지 않는 상태에서 QR 테스트로 로그인만 확인한다.
2. 만료·재사용한 코드가 거부되는지, 같은 사용자의 UID가 두 기기에서 같은지 확인한다.
3. 응답, 서버 로그, 앱 파일에 비밀값이 없는지 확인한다.

### 인증서 교체

토스는 인증서를 두 개 이상 등록할 수 있다고 안내한다. 콘솔에 표시된 만료일보다 충분히 일찍 교체한다.

1. 새 인증서를 발급해 1번 확인을 다시 한다.
2. 인증서와 키를 각각 새 버전으로 등록한다. 두 버전을 한 번의 배포에서 함께 지정한다.
3. 로그인을 확인한 뒤 이전 버전을 사용 중지하고 토스 콘솔에서도 폐기한다.

**개인키가 노출됐다면** 파일이나 커밋을 지우는 것만으로는 안전하지 않다. 바로 새 인증서로 교체하고 노출된 인증서를 폐기한다.

## 상태

| 항목 | 상태 |
|---|---|
| mock mTLS 교환, 인증서 오류, 만료·재사용 코드, 토스 응답 실패 | **PASS** (로컬) |
| firebase-admin custom token → Auth 에뮬레이터 → 사용자별 접근 | **PASS** (에뮬레이터) |
| 비밀값 노출 방지 검사 | **PASS** (알려진 패턴만 검사하며 Git 과거 기록과 압축된 `.ait` 내부는 제외) |
| 발급받은 인증서의 형식·유효기간 확인 | **NOT_RUN** (실제 파일을 읽지 않음) |
| Secret Manager 등록, 서버 권한, 배포 | **BLOCKED** (승인 필요) |
| 실제 토스 교환, QR 실기기, 두 기기의 UID 비교 | **BLOCKED** |
