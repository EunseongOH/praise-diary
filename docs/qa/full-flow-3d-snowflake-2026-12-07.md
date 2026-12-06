# 다정록 3D 유리병 + 눈꽃 전체 플로우 로컬 검수 (2026-12-07)

이 문서는 PR #41의 통합 검수 전용이다. `main`/운영 Firebase/실계정/Toss 배포와 무관하다.

## 원인 분석
- 홈의 '작품을 준비하고 있어요': 글 저장 문제가 아니라 기본 빌드가 `VITE_SNOWFLAKE_ARTWORK=0`으로 되어 있어서 Snowflake renderer가 등록되지 않았기 때문. 이제 **검수 전용 명령**에서 3D + 눈꽃을 함께 활성화.
- 병 속 쪽지 과도한 블러: PR #38 기본 `transmissionScale:1, dpr:2`과 달리 PR #41에서는 `0.5, 1.5`로 낮추었음. 해상도를 선택된 연구값으로 복구. 실제 토스 모바일 WebView에서는 성능 확인 필요.
- 입장 직후 다른 SVG 병이 나타났다가 3D로 갑자기 교체: 지연 lazy load 동안 안전용 SVG를 노출한 탓. WebGL이 사용 가능하고 3D가 준비 중이면 같은 크기의 **차분한 텍스트 준비 상태**를 보이며, 3D 성공 시 한 번만 전환. GPU/셰이더/청크 오류이면 승인된 K4/R2* SVG로 대체.
- 3D 추첨에서 원문 카드가 열리지 않는 예외: PR #41의 최초 통합 E2E 9개 중 2개에서 확인. 프레임 콜백 미도달 시에도 2700ms + 최대 1200ms의 watchdog으로 실제 선택한 일기를 여는 완료 경로를 마련. 후속 CI에서 재검증해야 함.

## 실행
PowerShell에서 이미 내려받은 별도 검수용 저장소에만 적용한다.

```powershell
cd C:\Users\User\dajeongrok-3d-integration
git pull --ff-only origin feat/rediscover-3d-integration-20261207
npm run dev:full-flow
```

일반 1건으로 눈꽃 생성/성장을 보려면 `http://127.0.0.1:5181/`에서 기존 sessionStorage 기록 사용.
가상 10건으로 꺼내보기 **해제→추첨→3D 펼침→일기 카드→덧붙인 마음→닫기→재추첨**을 확인하려면
`http://127.0.0.1:5181/?fullFlowDemo=1` 이용.

- 가상 10건은 다른 **sessionStorage key**, 별도의 기기 초안 `full-flow-preview` scope로 저장. 기존 일기는 건드리지 않음. 자동으로 문구/기록을 실제 Firebase에 쓰지 않음.
- URL 쿼리만으로 실제 빌드에 데모 기능이 켜지지 않음: `VITE_FULL_FLOW_DEMO=1`을 함께 컴파일해야 함. 운영 default OFF.
- `VITE_SNOWFLAKE_COMPLETION_REPLAY=0`을 유지해 실제 서비스의 저장 후 홈 전환을 검수. 연구용 15일 완성 정책은 사용자에게 노출하지 않음.
- 빌드의 3D는 `VITE_GLASS_3D=1` 전용. 운영 기본 OFF, 실기기 검수 전 출시 불가.

## 자동/실기기 검수
- `npm run check`
- `npx playwright test -c playwright.glass-integration.config.ts` (매번 별도 dist-glass-integration 새로 빌드)
- 기본 1일 실제 눈꽃 정지/성장; 10건 해제; 3D 입장 시 SVG 전환 깜박임 없음; 3D 원문 종료; 실패·WebGL2 없음·리듀스 모션 fallback; 320px/200% 글자; 원문 카드 접근성 초점.
- 3D 고해상도 렌더는 모바일 GPU 비용이 올라감. 실제 토스 iOS/Android 저사양 WebView에서 p95 프레임, 발열, 컨텍스트 손실을 확인한 뒤 점진적 활성화 판단.

CI가 전부 종료되기 전에는 기능 검수 완료나 main 병합 가능을 선언하지 않는다.
