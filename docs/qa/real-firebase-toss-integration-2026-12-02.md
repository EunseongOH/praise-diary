# 실제 Toss·Firebase 연결 구현과 검수 (2026-12-02)

기준: [프롬프트 53](../prompts/53_Claude_Code_Execute_Real_Firebase_Toss_Integration_2026-12-02.md), [명세 49](../spec/49_First_Visit_Home_Guidance_and_Firebase_Connection_2026-12-02.md). 명세 46~48의 날짜·마감·정정 규칙은 그대로다.

상태 표기: `PASS` 실행해서 확인 · `FAIL` 실패 · `BLOCKED` 외부 조건이나 승인 필요 · `NOT_RUN` 실행하지 않음

**`PASS`는 로컬 테스트, 데스크톱 Chromium, Firebase 에뮬레이터(`demo-dajeongrok-local`)에서 확인했다는 뜻이다.** 실제 Firebase 프로젝트, 토스 앱, 휴대폰에서 확인한 결과가 아니다. 가상 사용자와 가상 일기만 사용했다.

## 1. Firebase 프로젝트 읽기 전용 확인 (2026-12-02)

| 항목 | 결과 | 근거 |
|---|---|---|
| 프로젝트 | `dajeongrok-a5f49`(이름 dajeongrok) 존재, 로그인 계정이 조회 가능 | `firebase projects:list` |
| 권한 | 프로젝트 조회, 함수·Cloud Run 목록 권한 있음 | `testIamPermissions` 응답 |
| 리전 | 지정 안 됨 | `projects:list`의 Resource Location |
| Web App | 없음 | `apps:list` |
| Firestore | **API 꺼짐, DB 없음** | 403 "Cloud Firestore API has not been used … or it is disabled" |
| Cloud Functions | **API 꺼짐** | 403 "Cloud Functions API … disabled" |
| Firebase Auth, 요금제, 예산 | `BLOCKED` | CLI로 읽기 전용 확인 불가. 사용자 목록 내보내기는 실제 데이터라 실행하지 않음 |

사용자 결정(채팅): DB 리전은 서울(`asia-northeast3`). Blaze 전환과 DB 생성은 아직 승인 전이며 실행하지 않았다.

## 2. 구현

| 영역 | 내용 | 파일 |
|---|---|---|
| 실제 로그인 | `VITE_BACKEND=firebase`일 때만. 토스 `User.createAnonymousKeyAuthCode()` → `tossAuth` → custom token → `signInWithCustomToken`(메모리만) → `connectBackend`. 설정이 없거나 실패하면 '다시 시도' 화면. **데모로 넘어가지 않음** | `src/main.tsx`, `src/data/realBackend.ts`, `src/data/realConfig.ts` |
| 로그인 후 공통 | 가입 기록, 설정, 일기, 덧붙인 마음, 계정별 안내 기록을 읽음. 에뮬레이터 테스트도 같은 코드 | `src/data/connectBackend.ts`, `src/dev/emulatorBackend.ts` |
| 일기 삭제 | 서버 `POST /entries/{id}/delete`: 일기·색인·마음·수정 초안 본문을 한 트랜잭션에서 삭제. 서버가 지운 뒤에만 화면에서 제거 | `backend/drafts/draft-api.mjs`, `src/screens/App.tsx` |
| 전체 삭제 | 서버 `POST /account/delete-all`: 세대를 먼저 올리고 모든 일기 데이터 삭제. 끝나면 앱을 서버 기준으로 다시 시작 | 같음 |
| 탈퇴 | 서버 `POST /account/withdraw`: 계정을 먼저 닫고 `users/{uid}` 전체 삭제. **화면 없음** | `backend/drafts/draft-api.mjs` |
| 덧붙인 마음 | 저장·삭제를 Firestore 트랜잭션으로. 서버가 확인한 뒤에만 표시 | `src/screens/App.tsx`, `src/components/DiaryContent.tsx` |
| 설정 | 움직임 줄이기, 꺼내보기 열림, 저장 문구 순서를 서버에 저장. 하루 경계는 기존 서버 API | `src/data/connectBackend.ts` |
| 첫 방문 | 실제 빌드는 계정의 `artworkSeen`(`{가입 월}/first-visit`, `{가입 월}/home-hint`, `{이번 달}/entry-intro`)으로 판단. 기기 마커를 쓰지 않음 | `src/data/entryVisit.ts`, `src/screens/App.tsx` |
| 서버 함수 | `tossAuth`(인증서·키·pepper), `diaryApi`(비밀값 없음). 서울, Node 22. **배포하지 않음** | `backend/functions/`, `backend/package.json`, `firebase.json` |
| 재현성 | `package-lock.json` 추가(설치된 버전과 같음), CI를 `npm ci`로 | `package-lock.json`, `.github/workflows/verify.yml` |
| PR #29 CI 실패 | 첫 방문 화면이 눈꽃 스모크 테스트를 가림. 사용자처럼 닫도록 수정 | `scripts/smoke-ait-snowflake.mjs` |

## 3. 앱 시작부터 다시 열기까지

| 단계 | 결과 | 확인 |
|---|---|---|
| 앱 시작 → 토스 코드 | `BLOCKED` | 토스 앱 필요. 토스 밖에서는 10초 안에 실패하고 '다시 시도' 화면(REAL-05) |
| 토스 코드 → `tossAuth` mTLS 교환 | `BLOCKED` | 배포·인증서 등록 필요. 모의 토스 서버로 34개 테스트 통과 |
| custom token → Firebase 로그인 | 에뮬레이터 `PASS`, 실제 `BLOCKED` | Web App 등록·Auth 설정 필요 |
| 계정 확인·가입 월 | 에뮬레이터 `PASS` | DATEWIN, `GET /account` 테스트 |
| 일기 저장(서버 확인 후 성공) | 에뮬레이터 `PASS` | DD-17/18 |
| **앱 완전 종료 → 다시 열기 → 같은 기록** | 에뮬레이터 `PASS` | REAL-01: 브라우저 컨텍스트를 닫고 새로 열어 일기·마음 확인 |
| 실제 Firestore 저장·복원 | `BLOCKED` | DB 생성·함수 배포·실기기 필요 |

## 4. 테스트 (로컬: Windows, Node 22.15, 커밋 전 작업 트리. CI 결과는 PR에 기록)

| 명령 | 결과 |
|---|---|
| `npm run check` (초안 69, 비밀값 검사기 6, 첫 방문·실제 설정 6, 빌드, `check:secrets` 포함) | **PASS** |
| `npm run test:firebase` | **PASS** 55/55 (새 3개) |
| `npm run test:draft-sync` | **PASS** 28/28 (새 5개) |
| `npm run test:e2e` | **PASS** 103/103 |
| `npm run test:auth` (서버 함수 연결 3개 포함) | **PASS** 37/37 |
| `npm run test:ait` | **PASS** 5/5 |
| 데이터 계약·토스 클라이언트 | **PASS** 14/14 |
| `npm run test:real:failclosed` | **PASS** 1/1 (새 명령) |
| `npm run bundle:ait:review` + 눈꽃 스모크 | **PASS** (PR #29에서 실패하던 스모크 수정) |
| `npm run test:entry:e2e` | **PASS** 2/2 (설정 수정 후) |
| `npm run check:secrets` | **PASS** 405개 파일 |
| 서버 함수 진입점 로드 (`firebase-functions` 7.4.0, 임시 폴더 설치) | **PASS**: 두 함수가 서울 리전, `tossAuth`만 비밀값 3개 |
| 토스 실기기, 실제 Firebase | `BLOCKED` |
| 화면 낭독기, 휴대폰 글자 크기·키보드 | `NOT_RUN` |

검수 중 고친 테스트 문제:
- PR #29의 `test:entry:e2e`는 **PR #29 커밋에서도 실패**했다. `use.reducedMotion`은 Playwright 옵션이 아니어서 무시되고, '동작 줄이기'를 가정한 테스트가 모션 모드로 실행됐다. `contextOptions.reducedMotion`으로 고쳤다. `playwright.draft-sync.config.ts`에도 같은 설정이 있어 그 28개 테스트는 실제로 모션 모드로 실행된다(통과). 새 INTRO-07은 직접 `emulateMedia`로 설정한다.
- REAL-01은 처음에 서버 저장이 끝나기 전에 Firestore를 읽어 실패했다. 입력창이 닫힐 때(서버 확인 뒤)까지 기다리도록 고쳤다.
- REAL-05는 원래 있던 웹폰트 요청까지 외부 요청으로 셌다. 인증·Firebase·API 요청이 0건인지만 본다.
- 로컬 `.ait`는 커밋 전 Windows 빌드라 검사용일 뿐 업로드 후보가 아니다.

새 테스트:

| ID | 확인한 내용 |
|---|---|
| DEL-01 | 삭제하면 일기·색인·마음·수정 초안 본문이 사라짐. 잘못된 버전·이전 세대 거부. 다른 사용자는 지울 수 없음. 다시 보내도 안전 |
| DEL-02 | 전체 삭제: 세대 먼저 상승, 모든 일기 데이터 삭제, 가입·설정·안내 기록 유지, 다른 계정 그대로. 이전 세대의 초안·저장·재요청 거부 |
| DEL-03 | 탈퇴: 쓰기 차단 후 `users/{uid}` 전체 삭제. 다시 보내도 성공. 이후 요청 거부 |
| REAL-01 | 일기와 마음이 앱 종료 뒤에도 남고, 삭제하면 서버에서도 사라짐 |
| REAL-02 | 다른 기기가 고친 일기는 삭제가 거부되고 화면·서버에 그대로 |
| REAL-03 | 움직임 줄이기는 서버에 저장된 뒤에 바뀌고 다른 기기에도 적용 |
| REAL-04 | 화면의 전체 삭제가 서버에서 지우고 앱을 다시 시작. 다른 계정은 그대로. 기기 저장소에 본문 없음 |
| REAL-05 | 토스 밖의 실제 빌드: 개인 화면 없음, 데모 저장 없음, 외부 요청 0건, 다시 시도 가능 |
| INTRO-07 | 첫 방문은 계정 기준. 같은 계정의 다른 기기는 첫 방문 화면이 다시 나오지 않고, 다른 계정은 나옴. 기기 저장소에 마커 없음 |
| 함수 연결 | 요청·응답 전달, GET 본문 무시, 시작 실패 시 503과 고정 코드만 기록 |

## 5. 남은 출시 차단 항목

- **승인 필요(실행 안 함):** Blaze 전환, 서울 Firestore DB 생성, Web App 등록, Auth 설정, Rules·색인 배포, Secret Manager 등록, 함수 배포와 서비스 계정 권한, 실제 데이터 시험.
- **미구현:**
  - 7일 휴지통과 복원(정책 미정). 지금은 삭제가 즉시 영구 삭제다.
  - 탈퇴 화면, 약관·개인정보 동의 화면과 버전 기록. **동의 없이 실제 일기를 서버에 저장하는 출시는 불가.**
  - 월별 나눠 불러오기. 시작할 때 모든 일기와 마음을 읽는다(`ponytail` 주석). 기록이 많아지면 읽기 비용과 시작 시간이 늘어난다.
  - 그래픽 제안 저장(서버 미연결 안내 유지).
  - 계정별 요청 제한, 초안·세션 TTL 정책, 가입 시각 복구 도구.
- **실기기 확인 필요:** 토스 WebView의 실제 출처(`ALLOWED_ORIGINS`), `createAnonymousKeyAuthCode`의 응답 시간, 함수 URL 경로, 뒤로가기·키보드·화면 낭독.
- 저장 문구 순서와 꺼내보기 열림 기록은 일기 저장이 끝난 뒤 따로 보낸다. 실패해도 일기는 저장돼 있다. 꺼내보기 열림은 다음 시작 때 일기 수로 다시 기록하고, 문구 순서는 이전 값으로 남는다.
