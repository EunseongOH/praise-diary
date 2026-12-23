# 다정록 공개 업데이트 인수인계 — 2026-12-12

## 범위
운영자 확인: 다정록은 현재 정식 출시 중이고 네 채널용 공유 링크 발급을 완료했다. 현재 배포 ID와 실제 운영 커밋은 콘솔에서 재조회해야 한다. 최초 출시 manifest의 미검증 항목을 승인된 사실로 바꾸지 않는다.

2026-12-12 main 79e500c6da1f57363601f763fdb3ea2828532481, push CI 48889398413 PASS.
포함: PR #74/#75/#76/#79 전환 및 리텐션 이벤트·알림 코드·작성 딥링크, #80 2개 기록 → 2장 병 표시, #81 UTM 수신과 비공개 공유 QA. 구버전 운영 일기/계정/데이터는 그대로 유지한다.

## 실제 홍보 URL (운영자 제공)
> 2026-12-15부터는 확정 미리보기 이미지로 다시 발급한 5개 링크(Threads 포함)를 쓴다: `docs/launch/share-og-rollout-2026-12-15.md` §5, `update-rollout-2026-12-12.json`. 아래 표는 2026-12-12 기록이다.

| 채널 | HTTPS | 예상 utm_source |
|---|---|---|
| instagram | https://tossminiapp.com/s/BCp6xbws | instagram |
| youtube | https://tossminiapp.com/s/b9LGxaUr | youtube |
| tiktok | https://tossminiapp.com/s/tTONhdcl | tiktok |
| x | https://tossminiapp.com/s/F0jqXIf6 | x |
공통 organic_social / launch_2026_12 / profile_01. URL 뒤에 UTM을 다시 덧붙이지 않는다. 발급 완료 보고와 실제 외부 앱 진입/UTM/콘솔 전송 검증은 별개다. 링크는 `update-rollout-2026-12-12.json`에 등록했다.

## 공개용 빌드 절차 — 운영 설정이 있는 기존 로컬 환경
1. 최신 main fetch/pull(작업 트리 보존), CI 성공 확인, 실제 운영 번들 ID/커밋·기존 롤백 버전 기록. 운영 Firebase 웹 설정이 있는 기존 .env.firebase.local 재사용. 인증서·서버 키를 프론트 환경에 넣지 않는다.
2. `npm ci`, `npm run check`, `npm run audit:ait:strict`. strict에 남아 있는 10개 기존 게이트는 운영 콘솔/실기기/법적 증빙을 확인해 갱신하고 테스트는 실제 운영 승인과 독립된 fixture를 사용하도록 정리한다. 임의 true 표시/strict 우회 금지.
3. 분석 기능은 이번 업데이트의 요청 범위다. `update-rollout-2026-12-12.json`의 behaviorAnalytics.approved 및 4개 증빙은 실제 고지 게시·토스 데이터 처리 검토·적법 근거/동의 검토·전송 검증 계획 완료 후에만 기록. 동의가 필요하면 수집 전에 구현·검수한다. `docs/legal/analytics-reminder-notice-review-2026-12-12.md` 참조.
4. `npm run bundle:ait:release`로 생성. 빌더는 요청된 분석이 미승인일 경우 실패한다. 모든 QA/테스트 모드는 분석 OFF, 운영 알림은 기본 OFF. sandbox .ait 또는 doNotSubmit=true candidate를 정식 심사에 제출하지 않는다.
5. 실제 운영 .ait의 ait-build.json commit/release/doNotSubmit/behaviorAnalytics, SHA256, deploymentId, 운영 Firebase project, 공개 약관 URL, 검수 UI/비밀정보 제외 확인. 새 번들을 비공개 테스트한 후 정식 업데이트 심사 제출.
6. 승인 후 출시 전환, 네 공유 링크 Android/iOS 외부 앱 진입 및 utm_source/medium/campaign/content 수신 확인. 콘솔 실제 이벤트 전송/파라미터 검증(집계 지연 가능), 전환/활성 지표 설정. 이상 시 이전 정상 버전 롤백.
7. 자동 푸시는 템플릿 승인만으로 활성화하지 않는다. 별도 reminderApi 운영 확인·본인 기기 테스트·동의/옵트아웃/발송제어 검수 후 운영 전환.

## 출시 노트 후보 (이용자용)
작은 기록도 더 잘 쌓여가는 모습으로 만날 수 있도록 유리병을 다듬었어요. 다정록을 더 편안하게 이용할 수 있도록 사용 흐름과 안정성도 개선했어요.
알림이 아직 OFF이므로 출시 노트에 알림 기능 제공을 약속하지 않는다.
