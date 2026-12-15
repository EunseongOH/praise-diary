# 독립 앱 계정 설계 — 제안, 구현 아님

## 합의된 요구
Android Google·카카오, iOS Apple·Google·카카오. 첫 일기 작성 전 로그인 강제 금지. 로그인 전에도 고유 식별자 부여, 로그인 이후 연결. 기존 토스 자동 인증 유지.

## 설계 후보
- 최초 실행에서 CSPRNG UUID installationId 발급. 설치 식별자/분석 식별자와 사용자 인증은 분리; UUID만으로 일기 접근 금지.
- 첫 일기는 기기 암호화 저장(키는 Keychain/Keystore), 원자적 쓰기/복구 후 작품 성장 경험, 이어 계정 연결 제안. 로그인 취소/실패 시 기록 유지. 비회원 계속 이용 및 서버 저장 시점은 아직 정책 확정 전.
- 서버 비회원 세션 후보: 고엔트로피 갱신 자격 증명 + rate limit/abuse control; 서버가 발급한 canonical UID 및 Custom Token 사용. 설치 ID를 자격 증명으로 사용하지 않는다. Firebase 익명 인증 직접 사용은 기존 custom-only Rules/API와 충돌하므로 별도 검증.
- 소셜 인증: 네이티브 Google/Apple/Kakao SDK 또는 적절한 외부 브라우저, 서버에서 issuer/aud/signature/expiry/nonce/state 및 필요 시 PKCE 검증. provider+issuer+subject 고유 인덱스 및 원자적 계정 연결, 이메일 기반 자동 병합 금지.
- 신규 연결: guest UID 유지. 이미 존재하는 회원 계정: 양쪽 소유권 검증 후 명시적 병합 확인. idempotent 작업, 실패 재개, 충돌 시 양쪽 원문 보존. 날짜 경계, 확정 월별 작품, 휴지통, 덧붙임, revision/epoch, 초안, 알림 및 개인정보 정책을 검토.
- 이전 세션 폐기 및 로그아웃 시 로컬 데이터/작품 캐시 정리. 계정 삭제 시 provider revoke(Apple 포함), 서버 데이터 삭제, 이전 세션 차단 및 외부 삭제 요청 경로.
- 기존 Toss UID/pepper/세션 및 보안 계약 변경 금지. Toss 계정 연결은 정책 확인 및 사용자 승인 후 별도 설계.
- 개인정보·분석 정책, 비회원 서버 데이터 수명 및 재설치 복원 제한을 확정하기 전 운영 배포 금지. 분석에 일기 원문·인증 토큰·설치 ID 원문 미전송.
- 개발은 emulator/demo 프로젝트에서 가상 계정만 사용. A/B 데이터 격리, race, 중복 연결, 병합 중단/재개, 탈퇴 후 이전 토큰, 네트워크 오류, 앱 강제종료, offline 기록 복구를 통과해야 함.
