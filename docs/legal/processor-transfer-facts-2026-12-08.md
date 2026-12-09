# 개인정보 처리방침 미확정 항목 — 공식 근거 확인 (2026-12-08)

이 문서는 `privacy-policy-draft.md`에서 **[확인 필요]**로 남은 항목을, 공식 문서와 운영 프로젝트(`dajeongrok-a5f49`)의 설정을 **읽기 전용으로** 조회해 정리한 것이다. 법률 자문이 아니다. 아래 "운영자 확인"이 끝나기 전에는 처리방침을 공개본으로 바꾸지 않는다.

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

## 3. 처리방침 문안 제안 (운영자 확인 후 반영)

**5. 처리업무의 위탁**

| 수탁자 | 위탁 업무 |
|---|---|
| Google Cloud Korea LLC (Google Cloud·Firebase) | 이용자 인증 및 칭찬일기·설정 정보의 저장·처리 |

**6. 국외 이전** (개인정보 보호법 제28조의8 제1항 제3호: 처리위탁·보관을 위한 이전으로, 처리방침 공개로 고지)

| 항목 | 내용 |
|---|---|
| 이전받는 자 | Google LLC (문의: https://support.google.com/policies/contact/general_privacy_form) |
| 이전 국가 | 미국 |
| 이전 항목 | 서비스 내부 식별정보(토스 계정과 직접 연결되지 않는 무작위 ID), 로그인 시각, 접속 IP 주소 |
| 이전 일시·방법 | 앱에서 로그인할 때마다 네트워크를 통해 전송 |
| 목적 | 이용자 인증(로그인 상태 유지) |
| 보유 기간 | 탈퇴 시 삭제(백업에서는 180일 이내 삭제), 접속 IP는 수 주 |

칭찬일기 본문·덧붙인 마음·설정은 서울 리전에 저장한다고 함께 적는다. 단, 로그 버킷 위치가 `global`이므로 "서비스 로그는 국외에 저장될 수 있다"는 문장이 필요한지, 또는 로그 버킷을 서울로 옮길지는 운영자가 정한다. 로그 버킷을 옮기면 새 버킷과 라우팅 비용·설정 변경이 생기므로 승인 없이 하지 않는다.

**2. 보유 기간 표**의 `[운영 환경 설정 확인 필요]`는 다음으로 바꿀 수 있다.
- 일반 서비스 접속·오류 기록: **30일**
- 클라우드 필수 감사 기록: **400일**. 관리 작업(배포·권한 변경)의 기록이며 칭찬일기 본문은 포함하지 않는다.

감사 기록의 실제 내용(2026-12-09 읽기 전용 집계, 2026-11-25 이후 263건, 본문은 출력하지 않음): 모두 관리 작업이다. 행위자는 운영자 계정 122건, 서비스 계정 108건, 표시 없음 33건이다. 이용자 인증(Authentication) 관련 기록은 0건이다. 운영에서 탈퇴가 아직 한 번도 없었으므로, 탈퇴 때 감사 기록이 생기는지는 테스트 탈퇴 후 다시 확인한다. 집계된 기록에는 데이터 접근(이용자의 일기 읽기·쓰기) 기록이 없다. 데이터 접근 감사 로그 설정 자체는 확인하지 않았다.

## 4. 운영자 확인이 필요한 것 (추측으로 채우지 않음)

1. **결제 계정의 결제 주소 국가가 대한민국인지.** Google Cloud 콘솔 → 결제 → 결제 프로필(계정 관리)에서 확인한다. 대한민국이면 수탁자는 Google Cloud Korea LLC이고, 아니면 위 표를 그 나라의 법인으로 바꾼다.
2. 로그 버킷 `global` 위치를 처리방침에 적을지, 서울로 옮길지.
3. 이전 버전 처리방침을 게시하는 방식(예: 같은 주소에 버전별 링크).
4. 공개 URL 게시 방식 승인(아래 5).

## 5. 공개 URL 후보 (새 유료 인프라 없음)

| 방식 | 주소 예 | 비용 | 비고 |
|---|---|---|---|
| Firebase Hosting (기존 프로젝트) | `https://dajeongrok-a5f49.web.app/privacy` | 무료 사용량 내 | 같은 프로젝트에 Hosting 배포가 새로 생긴다. 운영 배포이므로 승인 필요 |
| GitHub Pages (공개 저장소) | `https://eunseongoh.github.io/praise-diary/privacy` | 무료 | 저장소 설정 변경. 주소에 개인 GitHub ID가 드러난다 |

어느 쪽이든 공개본은 이 문서의 "운영자 확인" 1~3이 끝난 문안으로만 만든다. 앱의 링크(`VITE_PRIVACY_URL`, `VITE_TERMS_URL`)와 콘솔 등록 정보는 같은 주소를 쓴다.

## 6. 2026-12-09 문안 정리 결정

- 확정: Firestore·Functions 서울 리전, Firebase Auth 미국 처리, 일반 로그 30일, 필수 감사 로그 400일, 초안 TTL 12시간, 문의 90일, 휴지통 7일, 탈퇴 내역 90일.
- 운영 선택: 기존 global 로그 보관 위치를 **변경하지 않고**, 해당 위치의 제한을 유저 문안에서 숨기지 않는다. 실제 로그의 국외 처리 국가·법적 고지 범위는 공개 전 추가 확인 대상.
- 운영 선택: 정식 처리방침은 기존 Firebase 프로젝트의 Hosting에 게시하며, 업데이트 시 과거 버전도 같은 호스팅에서 접근 가능하게 한다. **실제 공개·배포는 아직 하지 않는다.**
- 유일하게 남은 외부 확인: Google Cloud 결제 프로필 국가(계약 법인 확정), 계정 접근 불가 시 연락 수단, 로그 국외 이전 고지의 법적 정확성.
- 공식 근거: https://firebase.google.com/support/privacy , https://cloud.google.com/terms/google-entity , https://www.law.go.kr/lsInfoP.do?lsId=011357
