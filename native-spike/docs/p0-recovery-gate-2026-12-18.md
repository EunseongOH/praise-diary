# P0 독립 앱 저장/복구 검증 기록 (2026-12-18 KST)

## 운영 환경 경계
- 이 브랜치의 `com.dajeongrok.spike` debug QA 앱만 사용. 일회용 emulator/simulator 및 가상 데이터 외 접근 금지.
- Firebase, 앱인토스 번들/배포, 운영 main, 기존 일기 저장 형식 또는 키 변경 없음.
- 서명된 simulator 앱과 실제 device/release 빌드는 구분한다. distribution credentials 불필요.
- 승인 기준: 같은 코드에서 browser + Android build/recovery + iOS signed native storage/product UI recovery 모두 성공. 서로 다른 커밋에서 성공한 경우 변경 내역을 비교하며 최종 CI도 별도 확인.

## 확인된 결과 (GitHub Actions)
- [50083072473](https://github.com/EunseongOH/praise-diary/actions/runs/50083072473): Android 암호화 초안 force-stop 복구, 정확히 1회 commit, 재실행 시 초안 미노출, 손상 초안/저널/첫 기록 보호 PASS. iOS runner 대기 후 취소.
- [50085878627](https://github.com/EunseongOH/praise-diary/actions/runs/50085878627): macOS 15/Xcode 26.3, ad-hoc signed build 성공. native write/read/corrupt-draft/corrupt-journal/corrupt-first PASS. 실제 WKWebView + Capacitor bridge seed/draft-write/draft-commit/verify/corrupt-draft PASS. Android build 429 from Maven Central (실행 전 dependency download 실패). 실패 job 재실행 요청.
- [50086609140](https://github.com/EunseongOH/praise-diary/actions/runs/50086609140): 같은 제품 코드; macOS 26 러너 변경만 포함. Android build와 recovery 전부 PASS. iOS signed build 성공, `xcrun simctl bootstatus -b` OS 데이터 마이그레이션 중 ETIMEDOUT. 앱 설치 전이므로 저장소 실패로 분류하지 않는다.
- 과거 [50078159722](https://github.com/EunseongOH/praise-diary/actions/runs/50078159722): unsigned simulator build 성공 후 native write FAIL. 당시 marker는 phase만 기록해서 exact OSStatus는 확보하지 못했음. 동일 macOS 15 환경에서 ad-hoc signing 후 서명된 경로의 실제 write/read/UI recovery가 성공했음을 확인. 원래의 정확한 실패 원인은 무서명 대조 실험 결과와 구분해 보고한다.

## CI 개선
- 검증된 macOS 15 표준 러너로 복귀. cold-boot OS 마이그레이션 시간만 12분으로 확대. 실제 저장/read/UI marker timeout, exact payload/ID, ciphertext/no-write, fail-closed assertion은 완화하지 않는다.
- QA bundle ID, simulator platform 및 code signature를 설치 전 확인. 앱 storage failure는 retry/skip하지 않는다.
- 선택적 일회성 unsigned control: commit message에 `[p0-signing-probe]`가 있을 때만 별도 derived data에 동일 코드의 무서명 simulator 앱 빌드. 서명 앱의 모든 회귀 검사가 끝난 뒤 동일한 disposable simulator에서 가상 QA 앱만 교체하고 새 run UUID로 native write marker 확인. 저장 실패 OSStatus가 Keychain을 가리키면 원인 확인; 설치/실행 실패·marker 없음·무서명 성공은 원인 단정 금지. 무서명 앱은 artifact로 업로드하지 않는다. signed gate 실패는 언제나 실패로 유지.
- 이 수정은 테스트 harness와 문서/워크플로만 변경한다. 실제 모바일 실기기, OS의 강제 전원 차단, 최초 방문 전용 및 수정 화면은 별도 검증 필요.

## 재현 가능한 QA 의존성
- 50115753863 browser: unpinned install selected glob 15.0.6; npm registry tarball 404 before build. No application test executed.
- Tracked native-spike/package-lock.json is extracted from the successful 50086609140 artifact 17130528601 (ZIP SHA-256 77b00c49c2563b2b6172c64b937e691db0446737cb7e44f8d8b0cd63253b6ae1, verified). Lockfile SHA-256 65f46d496ecfd50724b0d4d8f050e9cc9541e07f592c9093ebc536fb647806e2; glob 15.0.5, exact Capacitor 8.7.1 graph. All dependency archives resolved from npm registry and integrity-pinned.
- All QA builds now use npm ci from this tracked lock rather than runtime dependency resolution or exchanging newly generated lock artifacts. Root package.json/package-lock.json and production dependency graph are untouched.
