# 다정록 인앱 문의·미래 작품 제안 — 운영 검수

## 현황
- 그래픽 제안 화면은 있었으나 실서버 연결 시 제안 버튼을 숨기고 있었다. 이유는 기존 기록이 테스트용 sessionStorage에만 저장되었기 때문이다.
- 이번 작업은 질문과 작품 제안을 인증된 사용자 소유의 Firestore 하위 컬렉션에 보관한다.
- 토스 공통 내비게이션 고객센터는 그대로 남는다. 설정의 문의하기는 별도 접수 수단이다.
- 이용 안내 메뉴는 제거하며 약관·처리방침 초안은 검수용으로 보여준다.

## 서버 계약
- POST /support: requestId, kind(question|artwork), message(10~2,000자), artwork일 때 미래월 month.
- GET /support: 검증된 사용자 자신의 최근 문의·답변만 반환. UID는 인증 토큰에서 결정.
- HTTP 인증: Firebase custom-token 세션, 보안 규칙 기본 차단. 앱이 사용자 UID를 지정하지 못하게 한다.
- 서버 시각 기준 계정당 하루 5회까지 접수; requestId 동일 요청은 동일 본문이면 멱등 처리.
- 계정의 개인정보 안내 미확인 시 서버가 428 응답.
- 저장 위치: users/{uid}/supportTickets/{requestId}. 답변 관리: Firebase Console의 관리자 권한으로 status=answered, reply 문자열, repliedAt=Timestamp.
- 접수 후 90일 만료 expiresAt, 일일 자동 정리 작업에서 물리적 삭제, 조회 API에서 즉시 표시 제외. 계정 탈퇴 시 원칙적으로 전체 삭제. 모든 일기 삭제는 문의를 삭제하지 않음.
- 운영자가 문의에 답변하는 관리자 UI와 알림은 아직 없으며 콘솔에서 수동으로 처리해야 함.

## 배포 전 단계
1. PR 전체 CI 통과, Firebase Emulator 및 동일 UID/타인 UID 접근·멱등·일일 제한 검수.
2. Firestore 인덱스 supportTickets.expiresAt 컬렉션 그룹 ASC를 우선 배포하고 READY 상태 확인(기존 규칙과 인덱스 유지).
3. 실제 함수 리비전과 롤백 준비 확인 후 diaryApi·dailyCleanup 변경분 배포.
4. 가상 계정으로 실서버 접수·답변 조회·다른 계정 접근 차단 검수. 일기 원문이나 실제 이용자 문의는 테스트에 사용하지 않음.
5. 운영자 최종 승인 후 개인정보 처리방침·약관 확정. 공개 URL과 앱인토스 심사 게이트는 별개로 유지.

## 운영자 답변 절차 (Firebase Console, 2026-12-09)
관리자 화면은 따로 만들지 않는다. 답변은 운영자 Google 계정의 콘솔 권한으로만 쓴다. 일반 이용자에게는 쓰기 권한이 없다(Rules에 supportTickets 규칙이 없으므로 클라이언트 접근이 차단된다).
1. Firebase Console → `dajeongrok-a5f49` → Firestore Database → 데이터 → **쿼리 빌더**에서 범위를 *컬렉션 그룹*, 그룹 `supportTickets`, 정렬 `expiresAt` 오름차순으로 둔다. 컬렉션 그룹 색인 `expiresAt ASC`를 쓰며, 오래된 문의가 먼저 나온다. `status` 필터는 색인이 없어서 쓰지 않는다. 목록에서 `received`를 눈으로 고른다.
2. 문서를 열어 세 필드를 고친다: `status` = `answered`(문자열), `reply` = 답변 문자열, `repliedAt` = 현재 시각(타임스탬프). 다른 필드(`message`, `ownerId`, `expiresAt` 등)는 건드리지 않는다.
3. 이용자는 앱의 문의하기 화면에서 "다정록의 답변"과 "답변 완료" 표시를 본다. `reply`만 넣고 `status`를 바꾸지 않으면, 답변은 보이지만 상태는 "접수됨"으로 남는다. 그러니 두 필드를 함께 바꾼다. 작품 제안(`kind: artwork`)은 이용자 화면에 목록으로 나오지 않으므로, 답변이 필요하면 별도 공지로 처리한다.
4. 문의 본문을 다른 곳(메신저·메일·문서)에 복사하지 않는다. 90일 뒤에는 자동 정리로 지워진다.
5. 토스 고객센터로 온 문의는 그쪽에서 답한다. 앱 내 문의와 합치지 않는다.

## 새 문의 알림 (저비용)
- diaryApi는 새 문의가 저장되면 `support_received question|artwork` 한 줄만 로그에 남긴다. 이용자 식별자와 본문은 남기지 않는다.
- 알림: Cloud Logging 로그 기반 알림 정책(`textPayload =~ "^support_received"`, 함수 diaryApi). 새 유료 서비스는 쓰지 않으며 무료 할당 안이다. 이메일 알림 채널을 만들려면 운영자 이메일 사용 승인이 필요하다. 승인 전에는 BLOCKED. 승인 전까지 운영자는 위 1번 쿼리를 하루 한 번 확인한다.

## 남은 운영 확인
- 문의와 작품 제안 데이터 보관 기간·삭제 지연 안내, 클라우드 위탁과 국외 이전 법률 정보.
- 탈퇴 후 앱 내 문의가 사라지므로 별도 개인정보 권리행사 채널.
- 문의 수신 알림과 관리자 답변 운영 절차.
- 이 PR로 운영 Firebase 또는 앱인토스의 배포가 자동 완료되는 것은 아님.
