# 꺼내보기 쪽지 펼침 → 실제 일기 화면의 단일 카드 전환 검수 (2026-12-07)

## 발견한 원인

PR #41의 기존 구현은 `JarArtwork` 안에 `preview={renderReader(...)}`를 렌더하고, `DRAW_DURATION=2700ms`가 끝나면 `completeDraw()`로 `rediscover`에서 `memory`로 이동하며 **미리보기 일기 카드를 제거한 뒤 `DiaryContent`를 새로 생성**했다. 이때 카드의 시작 위치와 헤더·덧붙이기 액션 노출 시점도 달라져 화면이 한 번 튀거나 겹쳐 보일 수 있었다.

## 변경한 화면 계약

- **한 장의 카드만 존재:** `App.tsx`가 하나의 `DiaryContent`를 `rediscover-reader-bridge` 컨테이너에 렌더한다. 뽑는 중과 실제 읽기 화면 모두 같은 React 요소 위치 및 같은 일기 ID 키를 사용하여 DOM을 보존한다.
- 3D 및 SVG는 직접 두 번째 일기를 렌더하지 않는다. 브리지 DOM ref만 받아 **동일한 실제 `.diary-paper`**에 펼침·이동·텍스트 등장 변환을 적용한다.
- 브리지는 뽑는 중에는 `aria-hidden` + `inert`, 클릭 불가. 카드를 펼친 뒤에는 기존 컨테이너가 그대로 인터랙티브한 읽기 화면으로 바뀌므로 새 카드가 갑자기 나타나지 않는다.
- 브리지의 화면 기준 위치를 고정하여 상단 `AppBar`나 탭바가 사라질 때의 위치 흔들림을 방지한다.
- 헤더 닫기 버튼과 오늘의 마음 덧붙이기는 펼침을 끝낸 다음 부드럽게 보여 준다. 실제 화면에서 키보드 초점은 닫기 버튼으로 이동한다.
- 컴포넌트 불러오기 실패, WebGL context loss, OS reduce motion 시 선택 기록과 기존 SVG fallback은 유지한다. 원문 내용·Firestore 데이터·추첨 알고리즘·잠금/해제 규칙은 변경하지 않는다.

## 검수 항목

- `tests/e2e/rediscover-motion.spec.ts`: SVG 추첨 도중 브리지의 불활성화, 실제 원문 진입 후 같은 `.diary-paper` 노드와 변경 없는 데이터 속성, 닫기 및 재추첨
- `tests/glass-integration/rediscover-3d.spec.ts`: 실제 3D 추첨에서도 동일 DOM 속성을 유지, 화면에 `.diary-reader`가 하나만 존재, 완료 시 브리지의 `data-phase=ready`
- 320px/200% 글자, OS 움직임 감소, 느린 GPU/컨텍스트 손실은 기존 E2E 범위로 다시 검증
- 화면 전환 중 그림자/다른 일기 카드/닫기 버튼이 나타나지 않아야 한다.
- WebView 실기기 모션 품질은 CI만으로 검증할 수 없으므로 출시 전 iOS/Android Toss 테스트 필수.

## 출시 상태

PR #41의 검수 전용 `VITE_GLASS_3D=1`에서 확인한다. 운영 기본 빌드에 3D를 활성화하지 않으며 `main`, Firebase, 실제 일기, Toss 배포는 변경하지 않는다. GitHub CI 최종 결과는 실행 완료 후 별도 확인한다.
