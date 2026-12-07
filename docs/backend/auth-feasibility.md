# 토스 인증 가능성 검토 (2026-12-01)

**결론: 문서와 SDK로는 설계한 흐름이 가능해 보이지만 실제 인증은 `BLOCKED`다.** 사용자가 mTLS 인증서를 발급받았고, 교환 코드는 mock 서버로만 시험했다. Secret Manager, 배포된 인증 서버, QR 환경이 없어 실제 토스 사용자로 시험하지 못했다. 구현과 등록 절차는 [`toss-auth-mtls.md`](toss-auth-mtls.md)에 있다.

## 확인한 내용

| 내용 | 근거 | 수준 |
|---|---|---|
| 비게임 앱도 사용자 식별 키를 발급받을 수 있음 | [공식 릴리즈 노트](https://developers-apps-in-toss.toss.im/release-note/en) | 공식 문서(검색 요약으로 확인) |
| 설치된 SDK 3.12.0에 `User.createAnonymousKeyAuthCode()`가 있음 | 설치된 패키지의 타입 선언 | 코드 |
| SDK 응답에 일회용 `code`와 유효 시간 `expiresIn`(초)이 있음 | 같은 타입 선언의 설명 | 코드 |
| `POST /api-partner/v1/apps-in-toss/users/anon-key/exchange`로 교환하고, 식별 키를 `success.anonKey`로 받음 | [사용자 식별 키 문서](https://developers-apps-in-toss.toss.im/api/user-key) | 공식 문서 원문 |
| 코드는 5분 안에 한 번만 쓸 수 있고, 미니앱별 mTLS 인증서가 필요함 | 같은 문서, [서버 API 연동](https://developers-apps-in-toss.toss.im/documentation/integration/server-api) | 공식 문서 원문 |
| `anon-key/verify`는 요청한 사람이 그 사용자임을 증명하지 않음 | 사용자 식별 키 문서 | 공식 문서 원문 |
| 오류가 HTTP 200과 `resultType: FAIL`로 올 수 있음(4011, 4095) | 사용자 식별 키 문서 | 공식 문서 원문, 실환경 확인 필요 |

교환 API의 요청·응답 형식은 2026-12-01에 공식 문서 원문으로 다시 확인했다.

## 안전한 흐름

1. 앱이 SDK에서 일회용 코드를 받아 HTTPS 서버로 보낸다.
2. 서버가 mTLS로 토스에 코드 교환을 요청한다.
3. 서버가 **토스에서 확인한 값**으로 내부 UID를 만든다(HMAC-SHA256).
4. 서버가 Firebase custom token을 발급한다.
5. 앱이 `signInWithCustomToken`으로 로그인한 뒤 Firestore에 접근한다.

`getAnonymousKey()` 값이나 클라이언트가 보낸 사용자 ID는 **로그인 증명으로 쓰지 않는다.**

## 구현할 때 주의할 점

- 현재 `createTossSessionClient`는 문자열을 받지만 SDK는 **객체**를 돌려준다. `async () => (await User.createAnonymousKeyAuthCode()).code`처럼 `code`만 넘겨야 한다.
- HTTP 상태만으로 성공을 판단할 수 없다. 성공 값과 식별 키가 **모두** 있을 때만 통과시킨다(구현함).
- HMAC 비밀값을 바꾸면 UID도 바뀐다. 기존 사용자를 옮기는 절차 없이 교체하면 **자기 기록에 접근하지 못한다.**
- custom token이나 Firebase 로그인 상태만으로 토스 연결이 계속 유효하다고 볼 수 없다. 연결 해제 시 처리 방법이 필요하다.

## 이번에 수정한 문제

인증 브리지가 허용하지 않은 출처를 403으로 거부하면서도 CORS 허용 헤더에는 그 출처를 넣고 있었다. 실패 테스트로 재현한 뒤 수정했다. CORS는 보조 수단이며 사용자 인증을 대신하지 않는다.

## 상태

| 항목 | 상태 |
|---|---|
| SDK 타입에 인증 코드 함수가 있음 | **PASS** |
| 모의 환경: 코드 누락, 위조 ID, 교환 실패, 잘못된 출처 거부 | **PASS** |
| mock mTLS 서버: 인증서 오류, 만료·재사용 코드, 호출 한도, 응답 실패 | **PASS** (실제 토스 API 아님) |
| mock 토스 → firebase-admin → Auth 에뮬레이터 → Rules | **PASS** (운영 토큰 서명 아님) |
| Auth 에뮬레이터: custom token 로그인 → Rules | **PASS** (실제 토스 인증 아님) |
| 실기기에서 코드 발급, 최소 지원 토스 앱 버전 확인 | **BLOCKED** |
| 실제 mTLS 교환, 만료·재사용 코드, 호출 한도 | **BLOCKED** |
| 같은 토스 계정의 두 기기에서 UID 일치 | **BLOCKED** |
| 연결 해제·탈퇴, 재가입, 인증서 교체 | **BLOCKED** |
| 실제 서버에서 custom token 발급 | **BLOCKED** |

실제 인증은 **일기를 저장하지 않고 먼저** 시험한다. 성공하면 가상 계정 2개로 DB 권한을 확인한다.
