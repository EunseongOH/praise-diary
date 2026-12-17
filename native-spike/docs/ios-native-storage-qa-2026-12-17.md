# 독립 다정록 — iOS 영속 저장 기반 (2026-12-17)

## 범위/보호
- com.dajeongrok.spike QA 앱 + synthetic data only. 앱인토스 배포/기존 Firebase/토스 사용자의 저장소와 연결하거나 수정하지 않는다.
- Android의 GuestVault/GuestJournal Java 구현/파일 형식은 변경하지 않는다. Swift와 Java 둘 다 동일한 JS bridge 인터페이스를 제공하며 OS 간 직접적인 암호화 파일 복사 또는 키 복제를 시도하지 않는다.
- iOS/Android에서 네이티브 플러그인 없거나 오류·잠금 발생 시 실패로 표시하고 메모리로 전환하지 않는다. 실제 web QA에서만 메모리 저장 허용, 새로고침 시 소실 명시.
- 기존 iOS QA는 메모리였으므로 기존 iOS 네이티브 파일의 마이그레이션 없음. 실제 iOS/Android 이용자 계정/동기화는 미연결.

## 저장
- Apple Security Keychain generic password, 파일별 독립 AES-256 key, kSecAttrAccessibleWhenUnlockedThisDeviceOnly, synchronizable=false. CryptoKit AES-GCM 무작위 nonce와 저장소 경계 AAD, encrypted-only file.
- Application Support 내 별도 no-backup QA 폴더, 파일 보호 complete, 원자적 쓰기 후 재읽기·인증·내용 확인. OS 잠금 도중 요청은 오류 처리. 하드웨어 전원 손실·Secure Enclave 내 AES key·iCloud 동기화를 보장하지 않는다.
- 첫 기록은 별도 GuestVault CAS + 원본 보존. Journal은 100편/12MB 이내의 QA 용도 snapshot; 같은 UUID/내용은 멱등, 다른 payload 충돌 및 다른 guest 거부. record 최대 100KB. Android는 SQLite 구현 그대로.
- 손상·잘못된 키·키가 남아 있는데 파일 없음·파일이 있는데 키 없음은 실패. Keychain이 재설치 후 남는 상황은 자동 초기화하지 않는다. iOS 초기 키 생성 뒤 파일 쓰기 중단도 명시적 복구가 필요한 상태. 운영용 계정 복구 및 설치 수명/백업 정책 결정 전에는 reset/실데이터 이관 금지.
- snapshot을 통째로 복호화/쓰기하므로 수년치 일기의 운영 전략으로 채택하지 않는다. Native SQLite/행 단위 암호화 및 장기 데이터 부하, 사용자 opt-in 백업/복구를 다음 단계에서 검토한다.

## 등록과 검증
- Capacitor 8.7.1 SPM template의 SceneDelegate rootViewController 1곳을 바꾸고, 실제 source target에 GuestStorage.swift를 추가한다. 템플릿이 예상과 다르면 실패하고 수동 검토. 재설치 스크립트는 멱등.
- 디버그 시뮬레이터 전용 launch-arg self-test는 run UUID별 경로와 Keychain 서비스에서만 실행(일반 QA 저장소 및 운영 파일 접근/삭제 없음). disposable simulator 새로 생성 후 build app-ID 검사, write/read/corrupt-journal/corrupt-first 순서로 프로세스 종료/재실행. 동일 ID retry, scope, 원본 보존, 누락 파일/키 실패, 암호문 확인. 결과 marker에는 phase/PASS/FAIL만.
- 이 테스트는 동일 Swift 저장 구현을 직접 검증하는 것으로 UI/JS bridge end-to-end, 물리 기기 잠금·재설치·업그레이드·실제 iPad 성능은 별도 검증 필요.
- 브라우저/Android 기존 스모크 유지, Node 30개(플랫폼 선택 2건 포함). macOS CI 실제 컴파일 및 iOS 실행 결과가 성공해야 검수 통과로 판정한다.

## 다음 단계
- 별도 암호화 draft 저장소: 본문/제목/날짜/질문과 고정 mutation ID, 작성·저장 대기 상태, 12시간 TTL(기존 정책), 저장 확인 시에만 해당 draft 삭제, 다른 guest/삭제 epoch에서는 격리. 작성 화면/수정/휴지통과 실제 연동은 이번 변경에 포함하지 않는다.
- 기존 miniapp의 12시간 초안과 7일 휴지통·월마감 정책 그대로 유지. 독립 앱에서 실제 구현·검증 전 운영 연결 금지.

참고: Capacitor v8 Custom Native iOS Code 및 Apple Keychain accessibility 공식 문서. 
