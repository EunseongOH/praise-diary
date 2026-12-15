# 독립 앱 공통 화면 통합 경계 (QA)
- 운영 main e4e6a0c 기준으로 src/backend/Firestore rules/앱인토스 설정/루트 의존성/배포 워크플로를 변경하지 않는다. CI diff allowlist 검사 및 독립 Vite 번들에서 Toss SDK/Firebase/운영 진입점 차단. QA appId com.dajeongrok.spike, 외부 API 연결 없음. 이 브랜치를 출시용 main에 그대로 병합하지 않는다.
- 기존 App.tsx는 Toss 인증·로컬 demo 저장·설정/알림과 강하게 결합. 독립 앱에서 그대로 실행하지 않는다. 기존 WriterLayout, HomeShell, CollectionScreen, MonthlyGraphicDetail, DiaryList, BottomNavigation 및 JarArtwork를 직접 재사용하고 QA 컨트롤러에서 연결한다. 읽기/설정 일부는 제한 표시. 기존 소스 변경 없이 화면 재사용 검증.
- 실제 첫 기록은 기존 QA vault에 저장, home/collection은 그 기록만 사용. 테스트 날짜 2026-12-16 고정. 기존 QA 기록이 존재하면 덮어쓰지 않는다. 브라우저/iOS 메모리, Android 네이티브 vault. 첫 기록 이후 추가 작성, 수정/삭제, 검색, 덧붙인 마음, 전체 계정 흐름은 미지원. 별도 first-visit 화면에서만 로그인 제안 시점 테스트. product QA는 최종 온보딩 아님. 실제 개인 기록 입력 금지.
- 다음 순서: Android 복구 테스트 성공 → 공통 feature/use-case 인터페이스와 native multi-record DB → 기존 UI 제품 컨트롤러 → 별도 Firebase staging 프로젝트 또는 emulator에서 인증/가져오기 검증. production project ID/토큰/데이터에 연결 금지. 소셜 로그인 검증과 앱 등록에 별도 환경 승인 필요.
- 기존 Toss 배포는 기존 브랜치 및 절차에서 독립 유지. 공유 src를 변경할 때는 양쪽 회귀 테스트와 명시 승인, 데이터 변경 시 별도 스테이징/복구 계획. 실제 운영 데이터는 읽기/쓰기/마이그레이션 하지 않음.
