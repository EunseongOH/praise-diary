# 개인정보 처리·위탁 근거 및 운영자 확정 사항 (2026-12-09)

이 문서는 이용자에게 제공하지 않는 내부 사실 확인 기록이다. 사용자에게 보이는 정보는 `privacy-policy-draft.md`의 전문을 기준으로 유지한다.

## 1. 운영 프로젝트에서 확인한 사실 (2026-12-08 조회)

| 항목 | 값 | 확인 방법 |
|---|---|---|
| Firestore 위치 | `asia-northeast3` (서울), 삭제 보호 ON, PITR OFF | Firestore Admin API `databases/(default)` |
| Cloud Functions 위치 | `asia-northeast3` (tossAuth, diaryApi, dailyCleanup) | Cloud Functions v2 API |
| Firebase Authentication | 사용 중 (토스 연계 custom token 로그인, 이메일·전화번호 없음) | 코드 `backend/functions/index.mjs` |
| 일반 로그 버킷 `_Default` | **30일** 보관, 위치 `global` | Cloud Logging API `buckets` |
| 필수 감사 로그 `_Required` | **400일** 보관(변경 불가), 위치 `global` | 같은 API |
| 결제 계정 | 연결됨 (Blaze) | Cloud Billing API `billingInfo` |

## 2. 공식 문서 근거

- **Firebase Authentication은 미국에서만 처리된다.** Firebase 개인정보·보안 페이지: Authentication은 "run only from US data centers", "processes data exclusively in the United States". 로그된 IP는 "a few weeks" 보관, 나머지 인증 데이터는 고객이 삭제하면 "removed from live and backup systems within 180 days". (https://firebase.google.com/support/privacy)
- **Cloud Functions는 IP를 서비스 제공을 위해 일시적으로만 저장한다.** (같은 페이지)
- **유료 Google Cloud·Firebase 서비스의 계약 법인은 결제 주소로 정해진다.** Google Contracting Entity 표: South Korea → **Google Cloud Korea LLC**("Unless previously agreed with Google otherwise"). 미국 및 표에 없는 지역 → Google LLC. (https://cloud.google.com/terms/google-entity)
- Firebase 서비스의 고객 데이터는 일반적으로 Firebase Data Processing and Security Terms가, GCP 약관을 따르는 서비스(Firestore, Cloud Functions 등)는 Cloud Data Processing Addendum이 적용된다. (https://firebase.google.com/support/privacy)

## 3. 확정된 운영 사실과 결정

- **계약상 Google Cloud 수탁 법인:** Google Cloud Korea LLC. 운영자가 2026-12-09 직접 확정함. 한국 결제 주소일 때 Google 계약 상대가 해당 법인이라는 공식 약관 근거를 확인함.
- **개인정보 국외 이전 상대:** Firebase Authentication의 미국 내 인증 처리 상대는 Google LLC로 별도 안내. 한국 계약 상대인 Google Cloud Korea LLC와 혼동하지 않음.
- **문의 경로:** 이용자용 약관·설정·권리 행사 문의는 전부 `다정록 앱 내 설정 → 문의하기`로 통일. 임시 이메일이나 가짜 외부 연락처를 만들지 않음.
- **로그:** 기존 `global` 저장 위치를 변경하지 않고 일반 로그 30일, 필수 감사 로그 400일 정보를 개인정보 방침에 반영함. 전체 로그가 서울에서만 저장된다고 주장하지 않음.
- **데이터 보존:** 초안 12시간, 개별 삭제 기록 7일, 문의 90일, 탈퇴 관련 최소 기록 90일(서버 정책과 QA 확인 결과 기준).
- **문서 표시:** 앱 내 법률 전문에서 검수·임시·미확정 표기를 제거하되, 운영 중인 실제 설정과 다른 내용을 추가하지 않음.

## 4. 정식 출시 작업에서 별도로 검증해야 하는 사항

- 이용자가 로그인 또는 앱 접근을 할 수 없는 때에도 개인정보 권리를 행사할 수 있어야 한다는 법률·심사 요건을 **현재의 인앱 단일 채널만으로 충족하는지** 검토가 필요함. 운영자는 우선 인앱 채널만 쓰기로 결정했으며, 불확실성을 이용자용 법률 문안에 임시 표시로 노출하지 않음.
- `global` 로그의 실제 해외 처리 국가·접근 범위 등 필수 국외 이전 고지의 정확성 검토.
- 기존 Firebase Hosting에 법률 문서를 정식 공개하려면 별도 배포와 HTTPS URL 확인이 필요함. 공개 URL은 실제 게시 전 임의로 입력하거나 생성된 것처럼 표시하지 않음.
- 첫 출시의 방침 시행일, 공지·동의 버전(`NOTICE_VERSION`), 앱인토스 콘솔의 링크를 일치시킬 것. 실제 적용 전 과거 날짜부터 공개됐다고 주장하지 않음.

## 공식 근거

- https://firebase.google.com/support/privacy
- https://cloud.google.com/terms/google-entity
- https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029334869
