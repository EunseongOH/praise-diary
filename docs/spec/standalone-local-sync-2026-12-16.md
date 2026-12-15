# 독립 앱 로컬 저장과 계정 연결 — 단계별 설계
[제안 / 검수용 코드] 기존 운영 draft API를 그대로 유지한다. 기존 서버의 mutationId, sessionId, writerId, clientChangeSeq, baseRevision, ownerEpoch/contentEpoch, CommitReceipt를 재사용한다. 날짜 유효 범위는 가입 월 첫날~KST 오늘이며, 서버는 닫힌 월의 새 일기에 artworkExcluded를 적용한다. 임의로 joinedAt/createdAt/closedBefore를 소급 수정하지 않는다.

## 현실적인 MVP
1. 첫 기록 및 미가입 로컬 기록은 네트워크 없이 저장. OS 보안 키 + native DB를 최종 후보로 둔다. 최초 화면은 DB 열기와 그래픽을 기다리지 않는다.
2. 회원 일반 수정/삭제/휴지통/덧붙임은 기존 서버의 권한/epoch/revision 계약을 우선 유지. 초기 출시에서 모든 회원 mutation의 offline 지원을 약속하지 않는다. 오프라인 초안 보존부터, 이후 별도 제품 결정에 따라 확장. 일기 한 편을 잃지 않기 위해 모든 데이터의 실시간 복제 시스템을 처음부터 구축하지 않는다.
3. 비회원의 계정 연결 후 명시적 가져오기를 위한 별도 서버 계약이 필요하다. 기존 beginDraft/commitEntry는 세션·가입일·서버 시각을 강제하므로 그냥 재사용할 수 없는 과거 로컬 기록이 있다. 인증된 계정, 기록 소유권, notice/동의, idempotency, epoch, 날짜, 기존 ID 충돌을 하나의 서버 transaction에서 검증. sourceRecordId→entryId 매핑 및 artworkExcluded를 포함한 receipt. 기존 회원 기록을 덮어쓰지 않는다. 날짜 정책 예외는 사용자 결정 전 자동 적용하지 않는다.
4. 계정 교체·탈퇴·전체 삭제 이후 오래된 대기열을 새 epoch로 자동 이전하지 않는다. 서버가 최종 권한을 판단한다. UI에서 잘못된 계정의 평문과 보류 기록을 보여주지 않는다. 명시적 삭제 시 로컬 원본/대기열/키 정리 정책을 구현하기 전 운영 연결 금지.
5. 네트워크 재시도는 앱 활성화/연결 복귀 및 사용자 재시도를 먼저 지원. Android WorkManager/iOS BGTaskScheduler는 나중에 필요성이 입증될 때; 백그라운드 실행은 OS가 보장하지 않는다.

## 이번 코드
Node 24 node:sqlite 기반 guest/import-store.mjs: native DB 설계의 실행 가능한 참조 모델(앱에 포함하지 않음). AES-GCM 레코드별 암호화, AAD로 레코드 귀속, SQLite transaction, 영구 대기열, 계정/epoch 범위, receipt 확인, 충돌 보류. 키는 테스트 주입이고 native DB/Keychain/Keystore와 연결되지 않았다. ID·상태 메타데이터는 암호화되지 않으며 실제 보안 경계는 서버/OS adapter. 동기화 요청 발송 없음. 실제 제품 삭제/retention 및 최초 파일→DB migration 미구현. 원본은 시험 중 삭제하지 않는다. 실제 앱에는 가상 기록만 입력.

Android emulator job: debug APK 설치 → WebView 실제 UI에서 저장 → no_backup 파일 암호문 확인 → force-stop/reopen → 동일 원문 → 손상 파일에서 fail closed 검수. 에뮬레이터 전용, 실제 물리 기기 성능/내구성/IME 검증과 구분. CI에서 KVM/실행기 가용성에 따라 실패할 수 있다. 
