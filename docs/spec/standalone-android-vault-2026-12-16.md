# Android first-record native vault — QA implementation
[구현 실험] Android 1차 기록은 공식 AndroidKeyStore AES-256/GCM, noBackupFilesDir, AtomicFile 및 단일 worker를 사용한다. 키는 JS에 전달하지 않는다. bridge는 복호화된 현재 상태와 SHA-256 ciphertext CAS token을 제공하고, commit 완료 시 재읽기로 검증한다. 토큰은 인증이 아니다. 손상/키 손실/저장 실패에 메모리·평문 fallback 없음. 암호화 키 생성은 첫 화면 paint 기회 이후이며 실제 write ACK 전 성공 표시 금지. Android native plugin missing도 fail closed.

[범위] 첫 기록 1개 및 상태. UI와 JS heap에는 사용 중 평문이 존재한다. 루팅/악성 프로세스/XSS/화면 캡처/롤백 방지, OS 수준 HW-backed 여부 보장은 아니다. 강제종료 테스트 미실행. 실제 전체 일기·초안·검색은 단일 blob이 아닌 레코드 기반 transactional DB와 마이그레이션을 별도 설계. Android OS 백업에서 vault를 제외하므로 앱 삭제·데이터 초기화·기기 변경 시 비회원 기록 복구 보장 없음. iOS는 아직 메모리 QA. 실제 로그인 없음.

## 기기 검수
새 QA APK 설치(기존 debug 키가 다르면 QA 앱만 제거; 가상 데이터 삭제됨). 첫 방문 속도·저장 검수 메뉴에서 가상 문장을 입력하고 저장. 작품 확인 후 나중에 하기. 강제종료/재실행→같은 메뉴에서 원문·계정 제안 상태 유지 확인. 비행기 모드에서 반복. 저장 버튼 연속 클릭. 설정→QA 앱 데이터 삭제 후 재실행 시 새로운 상태. 실제 사용자 데이터 금지. 프로세스 종료 직전 저장 중단, 디스크 부족, 잘못된 키/암호문, 20회 성능 측정은 adb/emulator 및 기기에서 별도 자동화 예정. 실패 시 오류/기기/버전 기록하되 원문·키·UID를 로그로 보내지 않는다.

## 기술 선택
Android 공식 API만으로 작고 제한된 bridge를 유지하여 외부 secure-storage plugin의 유지보수/버전 호환 위험을 낮춘다. 정식 앱은 검증된 native DB/Keychain 설계 및 별도 보안 리뷰 후 채택. 게스트 서버 bootstrap은 개인정보/보존 정책 및 기존 가입일·월 확정 정책을 먼저 결정하고 구현한다.
