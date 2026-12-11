# 캠페인 공유 링크 발급·실기기 검수 (2026-12-12)

## 발급 규칙
Instagram 바이오: `intoss://dajeongrok?utm_source=instagram&utm_medium=organic_social&utm_campaign=launch_2026_12&utm_content=profile_01`.
같은 캠페인의 TikTok, YouTube, X는 utm_source만 변경한다. 게시물/광고는 별도 content/medium으로 발급한다. 실제 SNS 주소는 Toss SDK getTossShareLink의 HTTPS 반환값이며, 추측 생성하거나 그 주소에 직접 UTM을 덧붙이지 않는다. 네 채널의 실제 HTTPS URL은 2026-12-12 운영자가 발급 완료를 보고했다. 최신 발급 주소 및 출시 작업은 [공개 업데이트 문서](public-update-2026-12-12.md) 및 [운영 레지스트리](update-rollout-2026-12-12.json)를 참조한다. 실제 외부 앱 진입/UTM/콘솔 수신은 별도 검증한다.

## 비공개 검수
1. 이 PR의 전체 CI를 확인하고 sandbox .ait 번들을 생성한다(`npm run bundle:ait:review`). 비공개 업로드 후 QR의 deploymentId를 확인한다. 정식 출시용 후보/운영 번들에는 링크 발급 UI가 포함되지 않아야 한다.
2. 토스 앱에서 QR로 열고 초기 온보딩을 완료한 뒤 설정 > 캠페인 링크 검수 > Instagram > 토스 공유 링크 발급을 누른다. SDK가 HTTPS를 반환하면 주소 공유하기/텍스트 복사로 보관한다. 정식 출시 전 공유 API가 실패하거나 공개 링크가 열리지 않을 수 있으며, 이 경우 출시 후 같은 미니앱의 실제 Toss 환경에서 공식 SDK로 발급해야 한다. 일반 브라우저에서의 SDK mock 값은 사용하지 않는다.
3. QR 딥링크 자체로 UTM 검증: 원본 비공개 QR URL의 기존 필수 파라미터는 보존하고 queryParams에 URL-encoded JSON으로 다음 객체를 전달한다. 다른 운영 파라미터가 이미 들어 있으면 병합한다.
```json
{"utm_source":"instagram","utm_medium":"organic_social","utm_campaign":"launch_2026_12","utm_content":"profile_01"}
```
   - 개발자센터 예시: intoss-private://dajeongrok?_deploymentId=<실제 배포 ID>&queryParams=<위 객체를 URL 인코딩>
   - 설정 검수 화면에서 네 값이 일치하는지 확인. TikTok/X/YouTube 변경, 미태깅 진입, 잘못된 태그도 확인. 개인 정보나 일기 데이터 입력 불필요.
   - Android/iOS 각각 새로 진입하여 확인. 이 검사는 수신 파싱 검증이지 콘솔 이벤트 전송 검증이 아니다.
4. 출시 후 발급받은 HTTPS를 실제 Instagram 앱 내 브라우저에서 열어 다정록 홈으로 진입하는지 확인. 토스 미설치/설치 상태, 재진입, 다른 SNS를 구분하여 확인한다. 출시 전 QR이나 테스트 URL은 바이오에 게시하지 않는다.

공개 공유 링크도 queryParams JSON으로 전달될 수 있으므로 직접 쿼리와 JSON 양쪽을 검증한다. 웹뷰 또는 Environment.initialURL의 허용된 네 필드만 채택하고 잘못된 태그를 다른 주소와 합치지 않는다.

## 실제 수집 및 출시 게이트
- 현재 빌더는 비공개 QA에서 VITE_BEHAVIOR_ANALYTICS를 비활성화한다. 공개용 release에서는 운영 레지스트리의 요청·승인·고지·검증 조건을 만족한 경우에만 활성화한다. 캠페인 값은 네 필드만 cold launch에 메모리에 보관하고 개인/일기 정보는 제외한다.
- 개인정보 처리 목적/항목/기간/위탁 및 동의 필요 여부의 법률 검토, 공개 정책 개정 및 필요한 동의 플로우, 이벤트/파라미터 등록·검증 계획을 먼저 확정한다. 이후 별도 승인된 분석 QA 빌드 및 운영 롤아웃에서만 수집을 켠다.
- 운영 콘솔에서 dj_app_ready, dj_writer_opened, dj_diary_saved 및 first_record=yes에 UTM 네 필드가 포함되는지 확인. 앱 진입과 SNS 링크 클릭 수를 동일하게 취급하지 않는다. 토스 설치 전/재실행/새 WebView의 attribution은 보장하지 않는다. 현재 구현은 첫 cold launch WebView 인스턴스 내 attribution만 보장하도록 설계한다.
- 링크 발급/공개 진입/콘솔 분석 각각 Android/iOS PASS 근거와 실제 URL을 운영 기록에 남긴 뒤 게시한다.

공식 문서: https://developers-apps-in-toss.toss.im/documentation/common/growth/share/miniapp-share-link.md
UTM 전달 답변: https://techchat-apps-in-toss.toss.im/t/utm/3840
