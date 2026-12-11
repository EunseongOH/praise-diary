# 다정록 — 내 기기 1대 기능성 푸시 실발송 QA

기준일: 2026-12-12. 푸시 캠페인은 **토스 콘솔 승인** 확인됨.
**실제 서버의 송신·기기의 도착·딥링크 클릭·자동 예약 발송은 별도로 미검증 상태.**

## 정책: 테스트만 보내고, 전체 자동 발송은 켜지 않는다

- 검수 캠페인: `dajeongrok-diary-reminder` (승인됨).
- 클릭 주소: `intoss://dajeongrok/write` (앱에서 라우팅 구현; 토스 기기 검증 필요).
- 토스 API 테스트 엔드포인트: `/api-partner/v1/apps-in-toss/messenger/send-test-message`.
- 사용자가 **자기 기기로 명시적으로 알림 동의**를 완료하고 해당 계정의 수신용 `anonKey`만 테스트 대상에 사용.
- 테스트 때도 **운영 서버의 `REMINDER_SENDING_ENABLED=false` 유지.** 테스트 목적이 아닌 개별 `send-message` 호출이나 모든 사용자 대상 스케줄러 실행 금지.
- 템플릿 승인과 앱의 알림 동의는 별개. 개발자 콘솔에서 템플릿 승인됐다고 모든 사용자가 동의한 것은 아님.
- 실기기 화면에서 데이터와 프로필이 본인 것인지 확인. 등록 이용자가 한 명이라고 가정해서 전체 사용자 발송을 허용하지 않음.

## A. 서버 선행 조건 (허가된 Firebase 운영 계정에서만)

1. Firebase 프로젝트 정확히 **`dajeongrok-a5f49`**인지 확인.
2. `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`, `AUTH_UID_PEPPER`가 **서버 Secret Manager**에 있고 만료되지 않았는지 확인. 이를 GitHub, 코드, ChatGPT 또는 프런트 `VITE_*` 환경변수에 복사하지 않는다.
3. `ALLOWED_ORIGINS`에 실제 토스 미니앱 origin이 있는지 확인. Firebase 사용자/토스 인증 환경이 정상인지 검사.
4. Firebase Emulator QA 및 Firestore 보안 규칙·인덱스 검수 통과 뒤 **`reminderApi`만** 별도 승인을 받고 배포한다. `diaryReminderDispatch`는 아직 배포/활성화하지 않거나 명시적으로 **OFF** 유지.
5. 개인정보 처리방침에 선택적 알림용 수신자 식별키, 설정 시각, 동의 여부와 중단·삭제 사항이 적절히 고지되었는지 확인. 비공개 QA에서도 개인정보 접근권한은 최소화한다.

## B. 최신 main에서 비공개 알림 QA 번들 생성

**Prerequisites:** 운영 설정을 사용하는 `.env.firebase.local`, 정상 CI 완료, 개인정보처리방침 공개 확인. 기존 번들 생성의 철저한 배포 잠금 유지.

```sh
npm ci
npm run check
npm run bundle:ait:reminder-qa
```

이 모드는 `VITE_REMINDER_FEATURE_ENABLED=1`, 실제 `VITE_REMINDER_API_URL=https://asia-northeast3-dajeongrok-a5f49.cloudfunctions.net/reminderApi`, 승인된 `VITE_REMINDER_TEMPLATE_CODE=dajeongrok-diary-reminder`만 설정한다. **운영 발송 제어 변수는 활성화하지 않음**, 행동 분석도 기본 OFF, `doNotSubmit=true`. 번들을 앱인토스 콘솔의 **비공개 테스트용 번들**에만 업로드한다. 운영 출시 또는 이용자 노출 금지.

콘솔에서 해당 .ait 번들의 `deploymentId`(UUID)를 확인한다. CLI 출력의 `deploymentId`와 일치하는지 확인한다.

## C. 본인 기기에서 실제 알림 신청

1. 토스 앱에 로그인한 자신의 계정으로 업로드한 **비공개 QA 번들**을 연다.
2. 다정록 설정 → **칭찬 기록 알림**을 켜고 오후 6:30 또는 8:30을 선택한다.
3. 토스 SDK의 **‘동의하고 알림받기’**를 승인한다.
4. 설정에 ON 상태와 선택 시각이 표시되고 앱을 재실행한 뒤에도 유지되는지 확인한다. 실제 Firebase 서버에 저장된 `users/{uid}/reminders/current`가 `enabled:true`, `consentAt`, `anonKey`, `contentEpoch`를 가진 상태여야 한다. 식별키를 UI·로그에 출력하지 않는다.
5. 토스 앱의 서비스별 알림과 휴대폰 OS 알림이 켜져 있는지 확인한다. 동의가 완료되어도 OS에 푸시가 실제 표시되는 것은 별도 검증이다.

## D. 본인 계정에 1회 테스트 발송

Google Application Default Credentials가 **프로젝트에 접근 권한이 있는 로컬 관리자 환경**에 설치돼 있고, 인증서 비밀값을 안전하게 환경변수로 읽을 수 있어야 한다. 여기에는 실제 값들을 적지 않는다.

설정할 환경변수(실제 값은 안전한 로컬 비밀 저장소):
- `TOSS_MTLS_CERT`, `TOSS_MTLS_PRIVATE_KEY`: 서버 API 인증용 PEM 인증서 및 키.
- `TOSS_TEST_FIREBASE_UID`: 현재 본인이 사용한 커스텀 로그인 Firebase UID. 스크립트가 허용된 단 한 계정의 활성 동의 정보만 조회한다.
- `TOSS_TEST_DEPLOYMENT_ID`: 비공개 QA 번들의 UUID.
- `TOSS_TEST_OWN_ACCOUNT_ONLY=YES`: 지정 계정이 본인의 동의 계정임을 운영자가 확인했다는 표시.

실행:
```sh
node scripts/smoke-reminder-test-send.mjs --send-test-only
```

스크립트는 사용자/쪽지/식별키·인증서 등 개인정보를 기록하지 않고 `send-test-message`에 한 번만 요청한다. 정상 응답이어도 기기 도착은 별도로 확인한다. `sentPushCount=0`인 경우는 성공으로 처리하지 않는다. 응답 `msgCount>0`이라도 `fail.sentPush[].reachedFailReason`에 동의·기기 수신 문제가 있을 수 있다.

`TOSS_TEST_ANON_KEY`를 직접 넘길 수도 있으나, 가능하면 **`TOSS_TEST_FIREBASE_UID`**만 지정하고 Firebase에서 이미 검증된 알림 계정의 키를 서버/관리자 환경에서 읽는 방식을 권장한다. 두 변수를 동시에 지정하면 실패한다.

## E. 판정

| 검증 | PASS 조건 |
| --- | --- |
| 알림 신청 | SDK 동의 후 서버 저장 ON, 재실행 후에도 ON |
| API 송신 | `resultType=SUCCESS`, `msgCount>0`, `sentPushCount>0` |
| 실제 수신 | 자기 스마트폰 OS 또는 토스 앱에 푸시 도착 |
| 클릭 이동 | 푸시를 누르면 `/write` 기존 작성 화면 열림 |
| 초안 복원 | 이전 작성 중 초안이 있으면 기존 복원 안내 |
| 자동 예약 조건 | 가상 계정 테스트에서 시간 일치/오늘 작성 제외/중복 방지 PASS; 실제 설정 시각 자동 수신은 **별도** 확인 |
| OFF | 끄고 다시 실행 시 OFF 유지; 활성 발송 대상 키 제거 |
| 기기 알림 미도착 | 토스 서비스별 알림·OS 설정·동의 상태와 `TERMS_DISAGREED_MEMBER` 등 발송 실패 사유 확인 |

참고: `https://developers-apps-in-toss.toss.im/documentation/common/growth/smart-message.md`

## F. 운영 전환은 별도 결정

비공개 테스트에서 성공했다는 것만으로 실제 이용자에게 자동 발송을 시작하지 않는다. 개인정보 고지, 장애·비용 알림, 서버 배치 처리율, 옵트아웃·재가입·날짜 경계 재검증을 완료하고 `REMINDER_SENDING_ENABLED`를 명시적으로 승인된 경우에만 변경한다. **일일 알림 자동 발송은 기본 OFF.**
