# 저장소 기준 상태와 검증 결과 (2026-12-01)

상태 표기: `PASS` 실행해서 확인 · `FAIL` 실패 · `BLOCKED` 외부 조건 필요 · `NOT_RUN` 실행하지 않음

**전체 제품은 출시 준비가 끝나지 않았다.** 실제 인증, 영구 저장, 화면과 Repository의 연결, 실기기 검수가 남아 있다.

## 작업 환경

| 항목 | 내용 |
|---|---|
| 시작 커밋 | `e090aad` (PR #16, PR #15의 기능 위에 문서 추가) |
| 작업 브랜치 | `feat/full-audit-firebase-20261201` (별도 worktree) |
| 보호한 작업 | 기존 worktree 3개와 미커밋 연구 파일은 변경하지 않음 |
| PR 관계 | #7~#16은 이어진 Draft PR이다. `main`은 최신 개발 버전이 아님 |
| 실행 환경 | Windows 11, Node 22.15, Java 24, Playwright 1.56.1(Chromium) |
| 프로젝트 기준 | Node 24. 로컬에서는 Node 버전 경고가 나오며, Node 24 결과는 CI에서 확인해야 함 |
| `npm ci` | **FAIL**: 저장소에 lockfile이 없음. 로컬과 CI 모두 `npm install` 사용 |

## 화면과 상태 구조

- 라우터 없이 `App.tsx`의 `Page` 상태로 화면을 바꾼다. 화면은 홈, 꺼내보기, 기억 보기, 도감, 월 상세, 작품 보기, 목록, 일기 상세, 작성, 저장 완료, 설정, 날짜 경계, 잠긴 달, 제안, 기록 관리, 서비스 정보다.
- 데이터는 `PrototypeState` 하나로 관리하며 `sessionStorage`에 저장한다.
- `DiaryRepository`, 토스 클라이언트, Firestore 어댑터는 **앱 화면에서 사용하지 않는다.** 기본 앱 번들에도 Firebase SDK가 포함되지 않는다.
- 그래픽 호출 위치는 [`02_Artwork_Surface_Matrix.md`](02_Artwork_Surface_Matrix.md)에 정리했다.

## 수정 전 결과 (`e090aad`)

| 검사 | 결과 |
|---|---|
| 개별 검사 14개 | 12개 **PASS**, 2개 **FAIL** (`check:syntax`, `check:popups`) |
| Playwright E2E | **PASS** 54/54 |

두 실패의 원인은 Windows에서 파일 URL을 잘못 바꿔 `c:\c:\...` 경로가 되는 문제였다. Linux CI에서는 나타나지 않는다.

## 찾아서 고친 문제

모두 수정 전에 실패를 확인하고, 수정 후 다시 실행했다.

| 문제 | 영향 | 커밋 |
|---|---|---|
| Windows 경로 오류 | 로컬 `npm run check`가 첫 단계에서 멈춤 | `d409c51` |
| 마음을 수정하면 원래 날짜와 작성 시각이 바뀜 | Repository 연결 시 기록 훼손 | `4754239` |
| 응답이 유실된 저장을 다시 시도하면 충돌 | 저장된 일기가 실패한 것처럼 보임 | `4754239` |
| 열린 꺼내보기를 다시 잠글 수 있음 | 확정 정책 위반 | `4754239` |
| 다른 기기와 동시에 수정하면 권한 오류 표시 | 잘못된 안내. 새 어댑터를 시험하다 발견 | `944d691` |
| 첫 기록만 아래→위로 나타나고 거의 한 번에 보임 | 확정된 성장 방향과 다름 | `7d376a3` |
| 쓰기 응답이 유실되면 캐시에 예전 목록이 남음 | Repository 연결 시 예전 일기가 표시될 수 있음 | `c05dd59` |
| 거부한 출처를 CORS 허용 헤더에 넣음 | 출처 제한이 일관되지 않음 | `c05dd59` |

Repository, 캐시, 브리지 문제는 아직 화면에 연결되지 않은 코드에서 찾았다. 현재 앱 사용자에게 일어난 문제는 아니다.

## 최종 로컬 검사

1일차 모션을 포함한 커밋 `2062883`에서 모든 단계를 다시 실행했고, 이후에는 문서만 바꿨다.

| 검사 | 결과 |
|---|---|
| `npm run check` | **PASS** |
| Playwright E2E | **PASS** 67/67 |
| 데이터 계약·토스 클라이언트 | **PASS** 14/14 |
| 인증 브리지·사용자 ID | **PASS** 7/7 |
| 출시 준비·앱인토스 연동 | **PASS** 9/9 (`c05dd59`에서는 **FAIL** 8/9, `5837ed4`에서 수정) |
| D1 스키마(선택하지 않은 비교안) | **PASS** |
| Firestore 에뮬레이터 `npm run test:firebase` | **PASS** 18/18 |
| `npm run bundle:ait:review` | **PASS** (샌드박스 전용) |
| `node scripts/smoke-ait-snowflake.mjs` | **PASS** (모션 경로 6개, Chromium) |
| `npm run audit:ait:strict` | `c05dd59`에서 예상대로 종료 코드 1, **출시 차단 유지** |
| GitHub CI(Node 24) | `7a5cf3a`(1일차 모션 추가 전) **PASS**. 이후 커밋의 결과는 PR #17에서 확인 |

`c05dd59`에서 출시 준비·앱인토스 연동 검사가 실패한 것은 테스트가 예전 "bottom→top" 문구를 요구했기 때문이다. 새 문구와 실제 CSS 키프레임을 확인하도록 바꿨다.

## 정책과 구현의 차이

| 항목 | 상태 |
|---|---|
| 눈꽃은 중심→바깥으로 성장 | **PASS** ([48번 결정](../handoff/48_User_Decisions_Artwork_Growth_and_Glyphs_2026-12-01.md)) |
| 눈꽃은 1일차부터 일부 글자가 움직임 | **PASS** (데스크톱 브라우저, [48번 결정](../handoff/48_User_Decisions_Artwork_Growth_and_Glyphs_2026-12-01.md)) |
| 12월 목표 미정(`targetDays: null`) | **PASS**. 15일 완성 연출은 검수용 |
| 1월 작품은 제작 전 | **PASS**. 가짜 미리보기를 보여주지 않음 |
| 앱 화면과 Repository 연결, 영구 저장 | **NOT_RUN**. 실제 인증을 확인한 뒤 별도 PR에서 진행 |
| 2단계 스냅샷 | **NOT_RUN**. 구현하지 않았고, Rules에서 해당 경로의 접근을 막음 |
| 1월 이후 작품을 위한 공통 타입 | **NOT_RUN**. 등록부의 화면·재생 타입이 아직 눈꽃 코드에 묶여 있음 |
| 앱인토스 다크 테마·외부 폰트 기준 | **BLOCKED**. 심사 기준 확인 필요 |

## 결정이 필요한 항목

1. 12월 정식 목표 일수
2. 늦게 동기화된 일기를 받아줄 유예 시간
3. 실제 Firebase 설정 변경. [승인 절차](../backend/firebase-setup-and-approval-gates.md)에 따라 하나씩 결정
4. 의존성 버전을 고정할 lockfile을 추가할지
