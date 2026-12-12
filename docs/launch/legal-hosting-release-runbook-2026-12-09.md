> **2026-12-12 개정본 게시 절차(현재 기준):** 공개 사이트는 Git 연동이 아닌 Vercel 프로젝트 `dajeongrok-legal`에 정적 파일을 직접 올리는 방식이다.
> 1. `npm run build:legal` → `dist-legal/`(현재 약관·방침, 2026-12-10 시행본 2개, 첫 화면).
> 2. 저장소 밖 임시 폴더에 `public/`(위 HTML)과 `vercel.json`(`cleanUrls: true`, `trailingSlash: false`, `installCommand: ""`, `buildCommand: ""`, `outputDirectory: "public"`)을 두고, 그 폴더에서 `vercel link --project dajeongrok-legal` → `vercel deploy --prod --skip-domain` → `vercel curl`로 바이트 비교 → `vercel promote`. 프로젝트 자체에 빌드 명령이 설정돼 있어 덮어써야 한다. 저장소 루트에서 배포하지 않는다.
> 3. `/terms`, `/privacy`, `/terms-2026-12-10`, `/privacy-2026-12-10`이 HTTP 200이고 로컬 파일과 바이트가 같은지 확인한다.
> 4. **`diaryApi`(`NOTICE_VERSION=2026-12-12`)는 새 앱 번들이 정식 출시된 직후 배포한다.** 앱 안의 전문은 번들에 들어 있어서, 먼저 배포하면 기존 앱 이용자가 10일 시행본을 보면서 12일 버전에 확인한 것으로 기록된다.

> **2026-12-10 공개 현황:** 아래 Firebase Hosting 절차는 예비/대체 배포 절차이며 **실제 공개 중인 법률 사이트는 별도 Vercel 프로젝트** `dajeongrok-legal`입니다. `https://dajeongrok-legal.vercel.app/terms`와 `https://dajeongrok-legal.vercel.app/privacy`를 배포한 뒤 각각 HTTP 200, 2026-12-10 시행일, 실제 전문을 확인했습니다. 이 작업은 Firebase Hosting·Firestore·Functions를 배포하지 않았습니다. 서버 `NOTICE_VERSION=2026-12-10`은 2026-12-10 `diaryApi`만 재배포하여 운영에 반영했습니다(아래 "배포 기록"). 인증된 실기기 응답 확인은 아직 남아 있습니다.

# 다정록 법률 문서 전용 Firebase Hosting — 안전한 배포 절차

이 브랜치에는 앱 Vite 번들과 **완전히 분리된** 정적 법률 문서 호스팅 구성이 있다.
`npm run build:legal`은 `docs/legal/terms-draft.md`와 `docs/legal/privacy-policy-draft.md`에서
`dist-legal/index.html`, `terms.html`, `privacy.html`을 생성한다. 이 산출물에는
일기 본문, Firebase 클라이언트 초기화 코드, 회원 식별정보, 토큰, 인증서가 없어야 한다.

## 공개 전 필수 검수

1. 실제 시행일(현재 문서 2026-12-10)과 서버 소스 `NOTICE_VERSION`(2026-12-10; 운영 배포 전)을 실제 게시일/공지 정책과 대조. **게시 이전 날짜부터 공개된 것으로 주장하지 않는다.**
   - `npm run audit:ait:strict`의 `notice_version` 게이트는 두 법률 문서의 시행일이 일치하고, `NOTICE_VERSION`이 해당 날짜(`YYYY-MM-DD`, 필요한 경우 `-v1` 등 개정번호)로 확정된 경우에만 통과한다.
   - 코드에 버전을 변경하는 것만으로 충분하지 않다. 실제 Functions 배포 후 서버가 반환하는 고지 버전, 저장되는 동의 버전 및 공개 HTTPS 전문이 동일한 정책인지 확인한다. 운영 Functions 업데이트는 별도 승인 대상이다.
2. 구글 클라우드 수탁자 Google Cloud Korea LLC (운영자 확정), 미국 인증 처리 상대 Google LLC (공식 근거)를 문안에서 구별.
3. 개인정보 권리 행사를 인앱 문의하기 하나로만 받는 정책이 로그인 불가·탈퇴 후 및 법정대리인 요청에서도 법적 요구를 충족하는지 판단. 검증되지 않은 상태를 법적 PASS로 표시하지 않는다.
4. Google Cloud Logging `global` 리전 관련 국외 처리·제공 등 추가 고지 필요성 확인.
5. 출시 체크리스트의 다크 테마 및 앱인토스 콘솔 필수 항목 확인.
6. Firebase Hosting의 기존 사이트·릴리스를 조회하고 **전용 사이트와 `legal` target만 사용**한다. 기본 사이트로 배포하는 명령은 금지한다. 실사이트 생성·Target 매핑은 운영자 승인 및 프로젝트 권한 확인 뒤에만 수행한다.

## Claude Code 실행 순서

```bash
git pull --ff-only
npm ci
npm run test:legal
npm run build:legal

# 반드시 운영 프로젝트를 지정한다. 이 단계는 조회만.
npx firebase-tools hosting:sites:list --project dajeongrok-a5f49

# 정식 공개를 승인하고 위 게이트를 확인한 경우에만 실행:
# 사전에 기존 사이트를 확인하고 새 법률 전용 사이트를 준비한 뒤,
# 프로젝트의 .firebaserc에 아래와 같이 실제 site id를 매핑해야 한다.
npx firebase-tools target:apply hosting legal <확인된-법률-전용-site-id> --project dajeongrok-a5f49

# 기본 Hosting 사이트는 변경하지 않으며 legal target만 배포:
npx firebase-tools deploy --only hosting:legal --project dajeongrok-a5f49
```

- 2026-10-15 이후 프로젝트에는 기본 Firebase Hosting 사이트가 없을 수도 있다.
  사이트가 없다면 배포 전에 콘솔/CLI를 통해 생성 여부와 예상 과금을 확인하고 사용자 승인을 받는다.
- Firestore Rules, Indexes, TTL 및 Functions는 위의 `--only hosting`으로 변경하지 않는다.
- 반드시 배포된 **실제 HTTPS 응답**에 다음을 확인: `/terms`, `/privacy`, 문서 내용·수탁자·문의처·모바일 레이아웃.
- 정상 공개가 확인된 **다음** `.env.firebase.local`에서 `VITE_TERMS_URL`, `VITE_PRIVACY_URL`을 설정하고
  정식 앱인토스 번들을 새로 빌드한다. 설정값을 코드/문서에서 허구의 URL로 확정하지 않는다.
- 이전 버전은 정책 변경 시 공개 사이트에 해당 시점의 **변경 전 문서 전문과 시행일을 함께 보존**한다.
- 빌드 과정에서 `dist-legal/`을 초기화하고 지정된 세 문서만 생성한다. 기존 파일을 배포하는 사고를 예방한다.
- Firebase Hosting의 배포는 법률 적합성 검토나 앱인토스 출시 승인과 동의어가 아니다.

## 운영 diaryApi의 동의 버전 동기화 (별도 배포)

GitHub 소스 `NOTICE_VERSION=2026-12-10`, 공개 이용약관·개인정보 처리방침의 시행일이 일치하더라도 **배포된 서버는 독립적**이다. 실제 서비스에서 동의 버전 변경을 완료하려면 운영 인증이 가능한 환경에서 다음 단계가 추가로 필요하다.

1. 배포 직전 PR #69가 병합되고 `main` CI가 통과했는지 확인한다.
2. Firebase 프로젝트와 현재 `diaryApi` 설정을 읽기 전용으로 확인하고 변경 범위가 `NOTICE_VERSION`뿐인지 점검한다.
3. 백업·삭제·Rules·tossAuth·dailyCleanup은 변경하지 않고 **해당 API 함수만 배포**한다.

```bash
git pull --ff-only
npx firebase-tools@15.37.0 deploy --only functions:dajeongrok:diaryApi --project dajeongrok-a5f49
```

4. 토스 실기기로 인증된 별도 가상 기록 계정에서 `GET account`의 `notice.required`가 `2026-12-10`인지 확인하고, 새 동의 저장 후 `notice.confirmed` 일치 및 재실행·일기 저장을 확인한다. **일기 본문·토큰·UID를 로그로 출력하지 않는다.**
5. 이미 예전 안내 버전을 확인한 사용자에게는 재동의 안내가 나타나는 것이 의도된 동작이다. 신규 가입·기존 사용자 모두 저장 전 안내를 확인할 수 있어야 한다.
6. 실제 서버 동기화를 검증하기 전에는 `NOTICE_VERSION` 운영 적용 완료로 기록하거나 정식 출시 조건을 통과 처리하지 않는다.

### 배포 기록 (2026-12-10)

| 항목 | 결과 |
|---|---|
| 기준 | `main` 9a794f4 (PR #69), CI 통과, 작업 트리 깨끗함 |
| 공개 문서 | `/terms`, `/privacy` 모두 HTTPS 200(HSTS). 같은 커밋으로 로컬에서 만든 `npm run build:legal` 결과와 **바이트 단위로 동일**. 시행일 2026년 12월 10일 |
| 배포 전 운영 | `diaryapi-00004-vok` = 커밋 174474c 소스(배포 원본 내려받아 비교), `NOTICE_VERSION='2026-12-draft'`. tossAuth `-00003-yek`, dailyCleanup `-00005-bay` |
| 사전 검증 | `check`, `test:legal` 4/4, `test:firebase` 84/84(이전 안내 확인 계정에 새 버전 요구, 확인 전 저장 거부 포함), `test:draft-sync` 45/45(안내 확인 전에는 작성 중인 글을 기기에만 보관), `--dry-run` 통과 |
| 명령 | `npx firebase-tools@15.37.0 deploy --only functions:dajeongrok:diaryApi --project dajeongrok-a5f49` |
| 배포 후 | `diaryapi-00005-hig`가 트래픽 100%. 배포 원본이 9a794f4와 동일, `NOTICE_VERSION='2026-12-10'`. tossAuth·dailyCleanup 리비전과 갱신 시각 변경 없음. `ALLOWED_ORIGINS`·서비스 계정·인스턴스·메모리 동일. CLI가 관리하는 `FUNCTION_SIGNATURE_TYPE` 변수만 빠짐(새 CLI 동작, HTTP 응답 정상) |
| 동작 | CORS: 토스 두 출처 204, 다른 출처 403. 인증 없는 요청 401. 배포 후 오류 로그 0건 |
| 데이터 | 배포 전후 읽기 전용 메타데이터 비교 결과 동일. 쓰기 없음 |
| 미실행 | 토스 실기기 인증 계정으로 `notice.required`·재확인·`notice.confirmed`·저장·재실행 복원 확인: 실기기 필요 |
| 되돌리기 | Cloud Run 트래픽을 `diaryapi-00004-vok`로 되돌리거나 174474c에서 같은 명령으로 재배포. 예전 버전으로 되돌리면 새 버전을 확인한 계정에 다시 확인을 요구함 |

## 앱인토스 2026-12-09 공식 등록 기준 (정정)

- 비게임 **앱 로고는 600×600px PNG(배경 불투명, 모서리를 둥글게 자르지 않음)**. 사용자 승인된 완성 시안만 등록한다.
- **스크린샷은 선택 제출**. 제출한다면 세로 636×1048 PNG 최소 3장 또는 가로 1504×741 PNG 최소 1장이 필요하다. 직접 제작한 이미지도 허용된다. 게임 앱 전용 썸네일(1932×828)을 비게임 출시의 필수 항목으로 오인하지 않는다.
- 앱인토스는 현재 만 19세 이상 이용자에게 제공된다. 이용자 연령을 임의로 확대한다고 표기하지 않는다.
- 앱 등록 페이지에 **고객문의 이메일 입력 항목**이 있다. 앱 안에서 '설정 → 문의하기'만 보이도록 하는 제품 결정은 유지하지만, 콘솔 등록 요구나 로그인 불가자의 권리 행사 문제까지 해결됐다고 간주하지 않는다. 운영자가 실제로 관리하는 이메일을 확인하기 전에는 값을 생성하거나 입력하지 않는다.
- 앱 내 약관·문의 링크는 Hosting 전용 공개 페이지와 별개이다. 출시 승인을 위해 법률·실기기 QA와 실제 콘솔 입력 상태를 확인한다.

근거: [앱인토스 미니앱 등록하기 공식 문서](https://developers-apps-in-toss.toss.im/guide/operation/console-workspace.md), [비게임 출시 가이드](https://developers-apps-in-toss.toss.im/checklist/app-nongame.md) (2026-12-09 확인).
