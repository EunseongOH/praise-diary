# 다정록 법률 문서 전용 Firebase Hosting — 안전한 배포 절차

이 브랜치에는 앱 Vite 번들과 **완전히 분리된** 정적 법률 문서 호스팅 구성이 있다.
`npm run build:legal`은 `docs/legal/terms-draft.md`와 `docs/legal/privacy-policy-draft.md`에서
`dist-legal/index.html`, `terms.html`, `privacy.html`을 생성한다. 이 산출물에는
일기 본문, Firebase 클라이언트 초기화 코드, 회원 식별정보, 토큰, 인증서가 없어야 한다.

## 공개 전 필수 검수

1. 실제 시행일(현재 문서 2026-12-07)과 서버 `NOTICE_VERSION`(현재 `2026-12-draft`)을 실제 게시일/공지 정책과 대조. **게시 이전 날짜부터 공개된 것으로 주장하지 않는다.**
   - `npm run audit:ait:strict`의 `notice_version` 게이트는 두 법률 문서의 시행일이 일치하고, `NOTICE_VERSION`이 해당 날짜(`YYYY-MM-DD`, 필요한 경우 `-v1` 등 개정번호)로 확정된 경우에만 통과한다.
   - 코드에 버전을 변경하는 것만으로 충분하지 않다. 실제 Functions 배포 후 서버가 반환하는 고지 버전, 저장되는 동의 버전 및 공개 HTTPS 전문이 동일한 정책인지 확인한다. 운영 Functions 업데이트는 별도 승인 대상이다.
2. 구글 클라우드 수탁자 Google Cloud Korea LLC (운영자 확정), 미국 인증 처리 상대 Google LLC (공식 근거)를 문안에서 구별.
3. 개인정보 권리 행사를 인앱 문의하기 하나로만 받는 정책이 로그인 불가·탈퇴 후 및 법정대리인 요청에서도 법적 요구를 충족하는지 판단. 검증되지 않은 상태를 법적 PASS로 표시하지 않는다.
4. Google Cloud Logging `global` 리전 관련 국외 처리·제공 등 추가 고지 필요성 확인.
5. 출시 체크리스트의 다크 테마 및 앱인토스 콘솔 필수 항목 확인.
6. 홈페이지가 **기존 Hosting 사이트**를 덮어쓰지 않는지 사이트 목록과 최근 릴리스 검사. 이 구성은 기본 Hosting 사이트에 **법률 문서만** 배포하므로 기존 사이트 콘텐츠가 있다면 배포 금지.

## Claude Code 실행 순서

```bash
git pull --ff-only
npm ci
npm run test:legal
npm run build:legal

# 반드시 운영 프로젝트를 지정한다. 이 단계는 조회만.
npx firebase-tools hosting:sites:list --project dajeongrok-a5f49

# 정식 공개를 승인하고 위 게이트를 확인한 경우에만 실행:
npx firebase-tools deploy --only hosting --project dajeongrok-a5f49
```

- 2026-10-15 이후 프로젝트에는 기본 Firebase Hosting 사이트가 없을 수도 있다.
  사이트가 없다면 배포 전에 콘솔/CLI를 통해 생성 여부와 예상 과금을 확인하고 사용자 승인을 받는다.
- Firestore Rules, Indexes, TTL 및 Functions는 위의 `--only hosting`으로 변경하지 않는다.
- 반드시 배포된 **실제 HTTPS 응답**에 다음을 확인: `/terms`, `/privacy`, 문서 내용·수탁자·문의처·모바일 레이아웃.
- 정상 공개가 확인된 **다음** `.env.firebase.local`에서 `VITE_TERMS_URL`, `VITE_PRIVACY_URL`을 설정하고
  정식 앱인토스 번들을 새로 빌드한다. 설정값을 코드/문서에서 허구의 URL로 확정하지 않는다.
- 이전 버전은 정책 변경 시 공개 사이트에 해당 시점의 **변경 전 문서 전문과 시행일을 함께 보존**한다.
- Firebase Hosting의 배포는 법률 적합성 검토나 앱인토스 출시 승인과 동의어가 아니다.
