# 다정록 독립 앱 기술 검증 (비배포)

상용 앱 아님. 실제 일기, 로그인, Firebase, 분석, 토스 인증을 사용하지 않는다. 기존 눈꽃 Canvas/worker와 Three.js 유리병 컴포넌트를 그대로 불러오는 분리된 앱이다. 검수용 UI는 제품 디자인이 아니다.

## 실행
루트에서 Node 24로 `npm ci`, 이어서 `npm --prefix native-spike install --no-audit --no-fund` 및 `npm --prefix native-spike run build`. 최초 설치가 만들어 낸 lockfile은 검토 후 커밋하고 다음부터 npm ci 사용. 기존 루트 package-lock 및 앱인토스 빌드 변경 금지.

Android: Android Studio / SDK 36 / JDK 21 환경에서 `cd native-spike`, `npm run android:init` (최초만), `npm run android:sync`, `npx cap open android`. USB 디버깅을 활성화한 테스트 기기에서 Debug 실행. 생성된 Android 프로젝트는 spike 한정 gitignore; 정식 채택 이후 별도 서명/네이티브 프로젝트 관리 정책 수립.

iOS: macOS / Xcode 26 이상에서 `npm run ios:init` (최초만), `npm run ios:sync`, `npx cap open ios`. 시뮬레이터는 서명 불필요, iPad/iPhone 실기기는 적절한 개발 서명 필요. TestFlight 업로드는 별도 승인. QA appId는 임시이며 스토어용 확정 ID 아님.

브라우저 smoke: 루트에서 `npx playwright install chromium`, `node native-spike/smoke.mjs`. 실제 OS 키보드 조합은 사람이 확인한다. 외부 요청이 없는지 검사.

## 의사결정 게이트
- 기기: 실제 Android 중급/저사양 각 1대 이상, iPad 및 iPhone 최소 1대. OS/WebView 버전과 모델, 테스트 빌드 SHA 기록.
- 눈꽃 1/5/15일의 글자·빛·움직임, 3D 유리병 1/2/5/15개 및 꺼내기, 다시 렌더링 20회 이상, 백그라운드 10회 이상.
- 한글 조합 중 입력/선택/붙여넣기, 키보드 개폐, 회전, 시스템 영역, 앱 재진입. 실제 개인 기록 입력 금지.
- rAF 5초 샘플은 참고 지표(중급 기기 60Hz에서 중앙 20ms 이내 목표, p95 33ms 이내 목표). 저사양 30fps급 이상 목표. rAF는 GPU 실제 표시 프레임이 아니므로 Android Perfetto/Android Studio profiler 및 iOS Instruments, 육안 동시 검증.
- 3D canvas 존재만으로 성공 주장 금지: 색/투명도/굴절/실제 픽셀, SVG fallback과 구분. 메모리 상승/컨텍스트 손실/발열/장시간 사용 기록. 성능 측정과 빌드 성공을 따로 기록.
- 판정: 실제 렌더러 및 안정성 통과 전 Capacitor 정식 채택 금지. 실패하면 최적화 후 재측정, 대안(네이티브/React Native)을 비교.
- 범위 밖: 토스 main/운영 Firebase/스토어 배포/실사용자 데이터. 제품 플로우 및 첫 일기 이후 로그인은 별도 단계에서 구현.

## Android 네이티브 첫 기록 저장
Android init/sync가 QA 전용 GuestVault 플러그인을 생성된 프로젝트에 등록한다. `첫 방문 속도·저장 검수`에서 가상 문장 저장 후 강제 종료/재실행을 검수한다. Android에서는 암호화된 로컬 저장을 사용하며 브라우저/iOS에서는 메모리 실험만 수행한다. 실제 데이터 입력 금지. 상세 절차는 `docs/spec/standalone-android-vault-2026-12-16.md` 참조.
