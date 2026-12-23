# 공유 미리보기 이미지 적용 (2026-12-15)

외부 홍보 링크(카카오톡·SNS)에 다정록 확정 이미지를 미리보기로 보이게 하는 작업 기록과, 다음에 이미지를 바꿀 때의 절차.

## 1. 결론

| 공유 경로 | 이미지 변경 가능 여부 | 근거 |
|---|---|---|
| A. 토스 상단 더보기(⋯) → 공유하기 | **불가.** 앱 아이콘과 버튼색으로 토스가 만든다. | 개발자 커뮤니티 공식 답변 2026-10-29 (`/t/topic/5083`), 2026-07-10 (`/t/og/4313`) |
| B. `getTossShareLink`로 발급한 홍보 링크 | **가능.** 두 번째 인자 `ogImageUrl` | 설치된 SDK 3.12.0 타입, 공식 문서 「미니앱 공유 링크」 |
| C. 앱 안의 별도 공유 기능 | 다정록에는 이용자용 공유 기능이 없다. 이번 범위 아님. | — |

이번 작업은 B만 바꾼다. 운영 앱 코드, Firebase, 분석·알림 설정은 바꾸지 않는다.

## 2. SDK와 공식 규격 (2026-12-15 확인)

- `@apps-in-toss/web-framework` 3.12.0(lock 고정, 운영 번들도 3.12.0): `getTossShareLink(path: string, ogImageUrl?: string): Promise<string>`. 타입 그대로 호출하고 `as any`·`@ts-ignore`를 쓰지 않는다.
  - 같은 버전에서 `getTossShareLink`는 `Share.createLink({ path, ogImageUrl })`로 대체 예정(@deprecated) 표시가 있다. 동작은 같아서 이번에는 바꾸지 않았다.
  - **`ogImageUrl`은 토스앱 Android 5.240.0, iOS 5.239.0 이상에서만 동작한다**(SDK JSDoc). 링크를 발급하는 운영자 기기의 토스앱 버전이 낮으면 기본 이미지로 발급된다.
- 이미지: 1200×600, 고화질, `https://` 절대 주소, 공개 접근 가능(공식 문서 「OG 이미지」, 커뮤니티 공식 답변 `/t/gettosssharelink-og/4713`).
- **파일 형식(WebP 여부)과 용량 제한은 공식 문서에 없다.** 실제 발급 결과로 판단한다(§5).
- 외부 플랫폼은 OG를 캐시한다. 이미 공유된 링크는 각 플랫폼 디버거로 캐시를 지워야 한다(공식 문서). 날짜가 들어간 이미지 파일명은 이미지 캐시 충돌만 줄이고, 링크의 OG 캐시는 갱신하지 않는다.

## 3. 링크 구조 (실제 HTTP 응답으로 확인)

2026-12-12에 비공개 sandbox 번들에서 발급한 기존 Instagram 링크:

```
https://tossminiapp.com/s/BCp6xbws
 → 302 https://minion.toss.im/BCp6xbws            (cache-control: s-maxage=86400)
 → 302 https://tossminiapp.com/d/dajeongrok/launch?path=?utm_source=instagram&...&referrer=ext.appsintoss.sdk_share
   og:image = s3.../appsintoss/share-og/108416/v4/<hash>.png   (토스 자동 생성 기본 이미지)
```

- 딥링크가 `intoss://dajeongrok?...`이므로, 비공개 번들에서 발급해도 결과는 **운영 앱 공개 랜딩**(`/d/dajeongrok`)으로 가고 `_deploymentId`가 없다. `intoss-private://` 링크(번들 테스트 푸시가 주는 주소)는 테스터 본인만 열리므로 홍보에 쓰지 않는다.
- 공개 링크인지는 HTTPS인지가 아니라 위 리디렉션 끝이 `/d/dajeongrok`이고 `_deploymentId`가 없는지로 판단한다.

## 4. 구현

- 확정 원본: `docs/marketing/share-og/share-2026-12-15.webp` (24,750 B, WebP 1200×600, sha256 `3244a9003d174355e46470e3f1c7e1a1e177ae5efb32efe42144e33c7f6edc1c`).
- `npm run build:legal`이 `docs/marketing/share-og/`의 `share-YYYY-MM-DD.webp|png`만 `dist-legal/og/`로 복사한다. 이전 이미지도 계속 공개된다(이미 발급한 링크가 그 주소를 참조).
- 공개 주소: `https://dajeongrok-legal.vercel.app/og/share-2026-12-15.webp` (Vercel `dajeongrok-legal`, 약관 사이트와 같은 프로젝트).
- 현재 이미지 주소는 `src/screens/CampaignShareQA.tsx`의 `SHARE_OG_IMAGE_URL` 한 곳에만 있다. 이 화면은 sandbox 검수 번들(`VITE_AIT_REVIEW_BUILD=1`, firebase 아님)에서만 보이고, 실제 번들은 빌드 검사가 `campaign-operator-qa` 표지를 거부한다.
- `tests/legal-site.test.mjs`: 원본=공개 파일 바이트 일치, 허용 패턴 파일만 공개, WebP 1200×600, SDK 호출이 같은 주소를 쓰는지 확인.

## 5. 실행 결과

2026-12-15 실행 결과. 여기에 PASS로 적지 않은 항목은 미검증이다.

**코드·CI**: PR #97 → main `2447a78` (PR 마지막 커밋 5aa6c46). 로컬 `npm ci`, `npm run check` EXIT 0, `test:ait` 6/6, `check:secrets` PASS. PR CI `check` PASS.

**이미지 호스팅 (PASS)**: Vercel `dajeongrok-legal` 운영 deployment `dpl_DDbnwGPzGG1urr7rBCJU5t2PpMJ8`(`--prod --skip-domain` → 바이트 비교 → `promote`). 롤백 대상 `dpl_DvDvkHkQk8aSsCbq9beXLcvVSqaZ`(2026-12-12 게시본). 공개 주소는 인증 없이 HTTPS 200, `image/webp`, 24,750 B, 1200×600, sha256 원본과 같음, 리디렉션 없음. 카카오·페이스북·트위터 크롤러 User-Agent도 200. 브라우저 표시 정상. `/`, `/terms`, `/privacy`, `/terms-2026-12-10`, `/privacy-2026-12-10`은 배포 전후 바이트가 같다.

**검수 번들 (PASS)**: sandbox, `doNotSubmit: true`, 분석·알림 OFF, Firebase·Functions 주소 0건, 경로 역슬래시 0, dist와 일치. `dajeongrok.ait` 5,142,047 B, sha256 `b3f01ebce6193302dc14f54491460b6312d7cb7509f852fd7fb728eb3dea33b9`, commit `2447a78`, SDK 3.12.0. 콘솔 버전 20261215-23, deploymentId `01a27953-38a1-715d-97f9-cec68259552c`, CREATED, 테스트 푸시 발송. 검수 요청하지 않았다. 운영 라이브 번들은 20261213-22 그대로.

**발급 링크**: 운영자가 위 번들에서 SDK로 발급(2026-12-15).

| 채널 | 발급 URL | og:image (HTTP) | 운영 앱 랜딩·UTM (HTTP) | 카카오톡 미리보기 | 실기기 진입 | 콘솔 UTM 수신 |
|---|---|---|---|---|---|---|
| Instagram | https://tossminiapp.com/s/lpDLS9Ke | PASS | PASS | 확정 이미지 표시(운영자 보고) | 미검증 | 미검증 |
| TikTok | https://tossminiapp.com/s/bvMxfBi2 | PASS | PASS | 확정 이미지 표시(운영자 보고) | 미검증 | 미검증 |
| YouTube | https://tossminiapp.com/s/PizmClu3 | PASS | PASS | 확정 이미지 표시(운영자 보고) | 미검증 | 미검증 |
| X | https://tossminiapp.com/s/zbkMnFFv | PASS | PASS | 확정 이미지 표시(운영자 보고) | 미검증 | 미검증 |
| Threads | https://tossminiapp.com/s/vRaeAVtn | PASS | PASS | 확정 이미지 표시(운영자 보고) | 미검증 | 미검증 |

- 새 링크 구조: `tossminiapp.com/s/X` → `minion.toss.im/X` → 크롤러에는 `og.toss.im/?returnUrl=minion.toss.im/Y&title=다정록&description=오늘의 칭찬이 작품으로 피어나는 곳&imageUrl=<확정 이미지>&appsintoss_launch_url=https://tossminiapp.com/d/dajeongrok/launch?path=?utm_…` (og:image·twitter:image = 확정 이미지). 모바일 브라우저 User-Agent로 따라가면 `tossminiapp.com/d/dajeongrok/launch?path=?utm_source=<채널>&utm_medium=organic_social&utm_campaign=launch_2026_12&utm_content=profile_01&referrer=ext.appsintoss.sdk_share`에 도착한다. `_deploymentId` 없음.
- `ogImageUrl` 없이 발급한 2026-12-12 링크는 토스가 자동 생성한 이미지(`s3…/share-og/108416/v4/…png`)를 쓰고 `og.toss.im`을 거치지 않는다. 이미지 지정 여부가 링크 구조 자체를 바꾸므로, **기존 링크는 이미지가 바뀌지 않는다.** 프로필 링크를 새 링크로 교체해야 한다.
- **카카오톡 미리보기:** 2026-12-15 운영자가 카카오톡에서 확정 이미지로 바뀐 것을 확인했다고 보고했다(어느 채널 링크로 봤는지는 따로 기록하지 않음. 5개 링크의 OG 메타데이터는 채널만 다르고 같다). WebP를 PNG로 바꿀 필요는 없다.
- HTTP 확인은 크롤러가 받는 메타데이터와 이미지 접근까지다. 카카오가 WebP를 실제 썸네일로 보여 주는지는 카카오톡 또는 카카오 공유 디버거(카카오 계정 로그인 필요)에서 확인해야 한다. 썸네일이 비면 같은 그림을 PNG로 바꿔(§6 절차) 다시 발급한다.
- 이전 링크(2026-12-12, 기본 이미지): Instagram `BCp6xbws`, YouTube `b9LGxaUr`, TikTok `tTONhdcl`, X `F0jqXIf6`(모두 `https://tossminiapp.com/s/` 뒤). 계속 운영 앱으로 연결된다.

## 6. 다음에 이미지를 바꿀 때

1. 확정 이미지를 `docs/marketing/share-og/share-YYYY-MM-DD.webp`(또는 `.png`)로 추가한다. 이전 파일은 지우지 않는다.
2. `CampaignShareQA.tsx`의 `SHARE_OG_IMAGE_URL`과 `tests/legal-site.test.mjs`의 파일명을 새 이름으로 바꾸고 PR → CI → main.
3. `npm run build:legal` → `legal-hosting-release-runbook-2026-12-09.md` 맨 위 절차로 Vercel 배포(스테이징 폴더 `public/`에 `dist-legal` 전체, `og/` 포함). 새 이미지 주소가 200·`image/*`·원본과 같은 바이트인지 확인.
4. 링크 발급 화면에 새 주소가 들어가야 하므로 **sandbox 검수 번들을 새로 빌드·업로드**(`npm run bundle:ait:review`, 콘솔 메모에 "검수 제출 금지")하고, 운영자 기기에서 설정 → 캠페인 링크 검수로 **링크를 새로 발급**한다.
5. **운영 앱 번들 업데이트·검수 요청은 필요 없다.** 링크는 운영 앱으로 연결되고 이미지는 링크 발급 때 정해진다.
6. 이미 발급한 링크의 이미지는 바뀌지 않는다고 보고, 프로필 등에 걸린 링크를 새 링크로 교체한다. 카카오 공유 디버거(https://developers.kakao.com/tool/debugger/sharing)로 새 링크의 미리보기를 확인한다.

## 7. 롤백

- 이미지 호스팅: Vercel에서 직전 운영 deployment로 `promote`(배포 기록은 결과 문서). 약관 페이지는 변경 전후 바이트가 같아야 한다.
- 링크: 이전 링크(`docs/launch/update-rollout-2026-12-12.json`)는 그대로 살아 있으므로 프로필 링크를 되돌리면 된다.
- 운영 앱·서버는 바꾸지 않았으므로 롤백할 것이 없다.
