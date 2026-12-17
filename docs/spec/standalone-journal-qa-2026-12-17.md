# 다정록 독립 앱 — 다중 기록 보존 QA (2026-12-17)

## 이번 변경의 경계
- 기존 토스 미니앱, Firebase 인증/Firestore/서버 함수/배포 파일은 변경하지 않는다.
- `feat/standalone-capacitor-spike`의 `com.dajeongrok.spike` 디버그 APK에서만 가상 텍스트로 검수한다. 실제 일기 입력 금지.
- 기존 첫 기록 암호화 파일은 그대로 둔다. 다중 기록 화면에 최초 진입하면 동일 ID·날짜·제목·문장·작성 시각·참고 질문을 가진 복제본을 별도 SQLite DB에 저장한다. 재진입은 동일 ID/내용 검증 후 멱등 처리한다. 원본 삭제·포맷 변경·서버 이관 없음.
- 브라우저/iOS는 기존 메모리 검수만 가능하며, 새로운 DB 화면은 Android 전용이다. 기존 공통 화면 QA는 여전히 첫 기록 한 편의 화면 연결 실험이다.

## 보존 설계
- Android no-backup 디렉터리, 별도 AndroidKeyStore AES-256 키, AES-GCM per-record 랜덤 IV, AAD에 guest/record UUID 결합. 날짜/본문/제목/질문/작성 시각은 암호화 payload 내부. SQLite에는 guest UUID, record UUID, 순서 등 최소 비식별 메타데이터가 남는다. 익명 ID는 계정 인증 증명이 아님.
- 단일 worker, SQLite 트랜잭션 + synchronous FULL, 커밋과 read-back 확인 이후에만 성공을 알린다. 같은 ID와 동일 payload는 재시도, 같은 ID에 다른 내용은 거부한다. 같은 날짜에도 독립 UUID로 여러 편을 저장한다.
- 기존 DB가 손상되거나 키가 없어지거나 guest 경계가 다르면 초기화 금지. 기존 키만 남고 DB 파일이 없는 애매한 경우도 거부한다. 첫 설치 초기화 중단 시 수동 QA 재설치가 필요할 수 있다.
- 최대 100편, 각 암호화 전 payload 100KB의 QA 한정 구현. 쓰기 전과 후 전체 레코드를 인증·확인하는 보수적 전략; 운영 전에는 커서 기반 조회, 장기 보존 성능, 손상 복구/백업, 키 수명, API 24–25 java.time 지원 및 플랫폼별 호환성을 검증한다. 현재 편집·삭제·검색·초안·동기화·실사용자 인증은 없음.
- 첫 기록 원본이 손상되면 현 QA 코디네이터가 guest 범위를 확인하지 못해 다중 기록 화면도 차단된다. 운영에서는 별도 검증된 guest 신원 복구와 명시적 복구 절차가 필요하다.
- 현재 스키마는 운영 DB 마이그레이션 설계가 아니다. 계정 연동 정책, 가입 전 날짜/작품 마감, 삭제/탈퇴 epoch, 동일인 판별, 개인정보 처리 경계는 독립 staging 검증 및 별도 승인 전까지 연결 금지.

## 검증 절차
- Node 24 단위 테스트: first-record/vault/startup/import reference/journal coordinator (22건).
- 브라우저: 기존 그래픽 및 제품 화면 smoke; Android 전용 DB 화면이 저장을 노출하지 않는지 검증.
- Android CI: 기존 브라우저-level CDP 가정을 제거하고 WebView page target에 연결. ADB 작업은 정확히 하나의 emulator 및 QA 앱 패키지만 허용. 첫 기록 저장 및 강제 종료 후 복구, 암호문 확인, 원본 바이트 불변, 같은 날짜/다른 날짜 추가 2편, 강제 종료 후 3편 복구, 손상된 SQLite 및 first vault 각각 덮어쓰기 거부. 실제 결과는 해당 커밋의 Actions 로그로 판정한다.
- 안전성: 기존 `check-production-isolation.mjs` 및 Vite import 차단 유지. 프로덕션 빌드/배포·실데이터 접근 없음. 실물 Android/iPad 및 iOS Keychain은 미검증.
