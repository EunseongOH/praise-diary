# 다정록 눈꽃 Worker 지연·실패 복구 — 2026-12-08

> 목적: 실제 이용자 기록 저장은 유지하면서, 눈꽃 계산 지연·Worker 오류가 빈 그래픽이나 무한 대기를 만들지 않도록 보호. 운영 데이터·Firebase·앱인토스 변경 없음.

## 문제와 기준

- 기존: Worker가 응답하지 않으면 `WORKER_TIMEOUT_MS=6000` 뒤 메인 스레드 계산 시작. Worker의 `onerror`/`onmessageerror` 부재, 대기 요청이 실패 상태로 남을 수 있음.
- 기존 화면: 캐시된 그래픽이 없는 동안 아무 내용이 없는 pending div. 스냅샷 계산 실패 시 UI에 오류/재시도 없음. React.lazy의 Suspense fallback도 `null`.
- 원칙: 6초는 화면 표시 보장 시점이 아니다. Worker 오류는 즉시 감지하지만 계산 시간이 느린 기기에 임의의 짧은 타임아웃을 강제하지 않는다. 구독/캐시/기록 내용을 콘솔·분석·URL에 기록하지 않는다.

## 구현

1. `SnapshotStore`: Worker `error`, `messageerror`, 잘못된 응답, `postMessage` 실패를 감지; 모든 pending Promise를 reject하고 실패 Worker를 종료. 해당 store에서는 다시 같은 불량 Worker를 만들지 않음.
2. `snapshots.ts`: 6초 응답 없음 시 Worker와 큐를 종료; 동일 입력을 메인 스레드에서 계산. 오류/지연/대체 계산 예외를 Promise로 전달해 화면이 영구 대기하지 않음.
3. `SnowflakeArtwork`: 첫 기록/빈 그래픽은 350ms 후 간단한 “눈꽃을 그리고 있어요.” 안내. 최종 계산 실패 시 “눈꽃을 보여드리지 못했어요.” 및 재시도. 저장 후 새 기록을 더했을 때는 먼저 검증된 기존 작품이나 이전 기록의 B 스냅샷을 새 그림이 준비될 때까지 보여 줌.
4. **개인정보 보호**: 이전 그림은 기존 기록의 id·날짜·생성시각·본문이 새 입력에서 모두 그대로 남아 있는 **추가 저장** 상황에만 임시 유지. 편집·삭제·다른 월 이동·모션 설정 변경 시 옛 본문 그림을 재사용하지 않음.
5. 저장 이후 성장 리플레이 자체가 실패하더라도 저장 성공 상태를 잠그지 않으며, 이전 그림 또는 실패 안내에서 재시도.
6. Suspense 동적 모듈 로딩에도 350ms 후 안내가 나타나도록 변경. 실제 작품을 대신하는 가짜 눈꽃/임의 텍스트는 만들지 않음.
7. 화면 재시도는 눈꽃 계산만 재시도하며 일기를 재저장하거나 서버 API를 호출하지 않음.

## 검수

- `npm run check`: 기존 전반 검사와 새 `test:snowflake-retention` 단위 테스트 연결.
- `tests/e2e/snowflake-worker-recovery.spec.ts`: Worker onerror → 즉시 대체, 응답 없음 → 350ms 진행 안내 → 6초 이후 계산, 기존 그림이 있는 상태에서 새 기록을 저장할 때 지연 중 검증된 그림 유지.
- `tests/snowflake-retention.test.ts`: 추가 저장·순서 변경은 허용하고 편집·삭제·대체·날짜 변경은 옛 그림 유지 금지.
- 별도 GitHub Actions `snowflake-resilience.yml`은 검수 브랜치에서만 npm check + Playwright snowflake 전용 테스트를 실행.
- 실제 Android/iOS Toss WebView 실패율·성능은 미측정. 브라우저의 강제 오류/지연 테스트 통과가 실기기 성능 보증은 아님.

## 운영 제한 및 남은 작업

- `WORKER_TIMEOUT_MS=6000`는 최후 대체 계산 시점으로 유지; 6초의 빈 화면은 진행 안내 또는 검증된 옛 그림으로 완화.
- 메인 스레드 계산이 무거운 기기에서는 일시적 프레임 중단 가능. 기기 성능·WebView 기반 장기 최적화는 별도.
- `main` 병합, Firebase 규칙/서버 배포, .ait 운영 제출, Vercel Preview 생성 없음.
- 기존 PR #46의 E2E 실패 3건은 이번 P0 Worker 복구 작업과 별개로 정리 필요.

최종 PASS는 관련 GitHub Actions 실행이 성공한 뒤 기록한다. 해당 실행 전에는 자동으로 완료 처리하지 않는다.
