# 독립 앱 QA — 초안 / 쓰기 불확실성 복구
## 범위
- 기존 출시 미니앱 및 Firebase와 연결하지 않는다. 독립 브랜치, com.dajeongrok.spike, 가상 기록만 사용. 기존 first-record 저장 형식 및 Android journal 파일/키/프로토콜은 변경하지 않는다.
- 새 GuestDraft bridge: Android Keystore AES-GCM / AtomicFile, iOS Keychain CryptoKit / 별도 sealed file. 각각 guest-draft-v1.enc, 독립 키, AAD 및 CAS 토큰. Native missing/corruption -> 실패; 네이티브에서 메모리 대체 금지. 브라우저는 페이지 세션 한정 휘발성 QA다.
- 다정록 공통 WriterLayout을 검수하는 product-qa 페이지에만 연결. first-visit 전용 화면, 기존 일기 수정, 계정/서버 초안, 삭제 epoch, 휴지통, 운영용 동기화는 아직 미구현. 현재 QA 날짜 범위와 100편 한도 유지.

## 사용자 흐름과 보존 규칙
- 진입 시 로컬 초안을 읽고 나서 작성 UI 활성화. 이미 존재하는 초안 덮어쓰지 않음. 제목/본문/선택 날짜/질문과 UUID 복구. 일반 초안 TTL은 마지막 수정 시각부터 12시간, 만료 시 읽는 시점에 논리적 tombstone 처리(백그라운드 물리 삭제를 주장하지 않음).
- 즉시 비동기 저장하되 한 요청 진행 중에는 가장 최신 편집만 대기. ack 전 강제 종료는 마지막 확인된 버전까지만 보장하며, 실제 전원 손실/OS 강제종료 순간 모든 키 입력 보장하지 않는다. UI에는 ack 후에만 임시 저장됨 표시. 실패 시 편집 내용은 화면에서 유지하고 재시도 제공.
- 저장 전에 pending 상태의 전체 payload와 고정 ID를 별도 암호화 저장소에 확인해야 journal/first-record commit 허용. 같은 ID와 같은 payload만 재시도, 저장 결과가 확인되면 해당 draft만 tombstone.
- 일반 12시간 TTL과 달리 미확인 pending은 자동 만료/자동 재전송하지 않는다. 확인된 동일 ID·내용이 journal에 있으면 재시작 시 초안 정리하고 저장된 화면을 보여 준다. 확인할 수 없으면 보존하고 사용자 재시도만 허용한다. 이 예외의 운영 보존 기간/사용자 확인·삭제 UX는 별도 의사결정 필요.
- 작성 취소 시 명시적 확인 후 해당 ID 초안만 정리. guest 불일치·stale writer·corruption은 fail closed. draft 실패에도 기존 읽을 수 있는 journal은 보여 주되 새 작성 차단.
- iOS 이전 CI: Swift build 성공, 자체 write 검증 실패. 원인은 아직 미확정. 시뮬레이터 adhoc signing으로 검증하며 Keychain OSStatus/고정 코드만 기록. 실제 키/기록/경로 로그 금지. 배포용 iOS 서명이나 실기기 검수 아님.

## 검증
- Node tests: TTL 경계/마지막 수정, pending 고정 ID와 clear 조건, ack loss, stale CAS, 다른 guest/schema 오류, title-only 편집, checkpoint 실패 시 commit 호출 차단.
- Chromium smoke: 기존 쓰기/달력/도감/꺼내보기와 임시 저장 ack 및 취소 유지.
- Android disposable emulator: ack 이후 force-stop → 원문 복구 → 저장 1회 → 재실행 시 초안 미노출; ciphertext 및 기존 첫 vault/DB 보존; draft corruption 시 기존 기록 읽기와 새 작성 차단.
- iOS disposable simulator: Swift 저장소 자체의 draft write/read/CAS 및 process restart, 원본 보존, corruption. JS bridge/UI 및 실제 iOS 키보드·잠금·백업·전원 손실은 아직 검증 필요.
- 운영 적용의 선결 조건: 해당 SHA CI 통과, iOS 실제 bridge 및 실기기 검수, 기존 출시 앱 회귀, 사용자 계정/삭제 경계/TTL 정책 확정. main 병합, 운영 DB, 배포는 하지 않는다.
