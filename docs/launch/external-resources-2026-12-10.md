# 외부 리소스·글꼴 점검 (2026-12-10)

감사 항목 `external_fonts`(`releaseEvidence.externalFontsAndRemoteResourcesReviewed`)의 근거.

## 변경
- `index.html`의 글꼴 CDN 링크 2개(jsdelivr Pretendard, Google Fonts 고운바탕)를 제거하고, 같은 글꼴 파일을 번들에 포함했다.
  - `pretendard@1.3.9`: CDN과 같은 버전, 같은 dynamic-subset woff2 92개.
  - `@fontsource/gowun-batang@5.3.1`: 400 굵기, woff2 95개. woff 대체 파일은 빌드에서 제외했다(`vite.config.ts`).
- 두 글꼴 모두 SIL OFL 1.1. 저작권 고지와 라이선스 전문을 `public/licenses/fonts-OFL.txt`로 번들에 함께 넣었다.

## 확인
| 항목 | 결과 |
|---|---|
| CDN 글꼴과 번들 글꼴의 렌더 비교(Chromium, 28px·15px 한글·숫자·영문) | 고운바탕 400, Pretendard 400·700 모두 다른 픽셀 0개 |
| 출시와 같은 설정(`--mode firebase`)으로 빌드한 결과물의 외부 주소 | 글꼴 CDN 없음. 서버 주소는 Firebase 인증·Firestore·자체 함수 주소뿐 |
| `npm run test:real:failclosed` (토스 밖 실서버 빌드) | 외부 요청 0건으로 강화한 뒤 통과 |
| 빌드 크기 | dist 약 5.7MB (앱인토스 제한: 압축 해제 기준 100MB) |

남은 외부 통신은 다정록 자체 서버(Firebase Auth, Firestore, 인증·일기 API)와 이용약관·개인정보처리방침 링크뿐이다.
