# 다정록 앱인토스 소개 스크린샷 (636 × 1048)

이 폴더는 스토어용 홍보 이미지만 만들어요. 앱 코드(`src/`)는 import만 하고 고치지 않아요. 빌드·배포·운영 데이터와도 연결되지 않아요.

## 실행

```bash
# 0) 한 번만: Playwright Chromium (저장소 devDependency)
npx playwright install chromium

# 1) 실제 앱 화면 캡처 → shared/app/*.png
#    journey 검수 빌드 + 가짜 fixture(sessionStorage), 390×844 @3x. 백엔드·Firebase 호출 없음.
node marketing/store-screenshots/scripts/capture-app.mjs            # 전체
node marketing/store-screenshots/scripts/capture-app.mjs rediscover # 일부만

# 2) 시안 렌더 → renders/<concept>/<set>/01..04.png (+ spread-12/34.png, manifest.json)
node marketing/store-screenshots/scripts/render.mjs                    # 4개 시안 전체
node marketing/store-screenshots/scripts/render.mjs floating-memories  # 하나만

# 3) 검수 페이지
node marketing/store-screenshots/scripts/serve.mjs   # → http://127.0.0.1:5292/preview/
```

- **GPU:** 눈꽃(WebGL)과 3D 유리병(three.js)을 그려야 해서 `--use-angle=d3d11 --enable-gpu`로 실행해요(`scripts/shared.mjs`). 다른 OS에서는 ANGLE 백엔드를 바꿔야 할 수 있어요.
- **폰트:** Pretendard와 Gowun Batang은 CDN에서 받아요. 로드가 끝날 때까지 기다리고, 실패하면 아트보드 제목이 `FONT ERROR`가 되면서 렌더가 실패해요. 대체 폰트로 조용히 저장되지 않아요.
- `renders/`, `shared/app/`, `dist/`는 생성물이라 git에 넣지 않아요(`.gitignore`). 위 명령으로 언제든 같은 결과를 다시 만들 수 있어요.

## 구조

| 경로 | 역할 |
|---|---|
| `fixtures/diaries.mjs` | 가상 일기: 12월 15일치와 04에서 읽는 2026-05-12 장미 일기. 실제 사용자 기록은 쓰지 않아요. 눈꽃은 12월 일기로만 만들어요. |
| `scripts/capture-app.mjs` | 실제 앱 화면 캡처. 꺼내보기 모션은 `page.clock`으로 0.9/1.5/2.0초 프레임을 정확히 고정해요. |
| `compose/` | 1272×1048 아트보드(두 장 한 쌍). 실제 눈꽃 엔진(`buildSnap` + `RefineCanvas`)과 실제 유리병 씬(`createJarScene`)을 그대로 띄워요. |
| `compose/concepts/*.tsx` | 시안 4종: quiet-editorial, floating-memories, from-words-to-art, screens-only(제출용 보수안) |
| `scripts/render.mjs` | 2× 렌더 → Chromium 고품질 리샘플 → 정확히 636×1048로 분할. PNG 헤더 크기까지 검사해요. |
| `preview/` | 검수 페이지: 시안 전환, 4장 연속, 확대, 전체 비교, 100/50/33/25%, 간격, PNG 다운로드, 01 비교, 디자인 노트, 내부 점수 |

## 세트

| set | 내용 |
|---|---|
| `serif` | 기본 세트예요. 카피는 Gowun Batang 700이에요. |
| `sans` | 카피를 Pretendard 650으로 바꾼 대안 |
| `serif-direct` | 1×로 직접 렌더한 비교본. 리샘플본이 기본이에요. |

## 01 글자 → 눈꽃의 근거

쪽지에서 떠오르는 글자는 임의로 고른 게 아니에요. 같은 fixture로 만든 눈꽃 Snap의 `rs.st.active[i]`(`entryId`, `sourceOffset`)를 보고, **그 일기의 그 위치에서 실제로 그려진 글자**만 골라요(`compose/kit.tsx`의 `drawnRun`, `flightsFor`). 날아가는 글자는 그 글자가 엔진에서 실제로 그려진 좌표에 도착해요. 시안 2는 `LetterSprinkle`을 써요. 그 일기에서 실제로 그려진 글리프 하나하나가 스프링클처럼 크기·밝기·투명도·초점을 달리해 눈꽃 가장자리에 모여요. 눈꽃에 닿을수록 옅어져 흡수되는 것처럼 보여요.

## 실기기 캡처로 바꾸기

토스 앱 안에서 찍은 화면(상단 내비게이션 포함)을 같은 파일명으로 `shared/app/`에 넣으면(`home.png`, `writer.png`, `rediscover-draw-0900.png`, `reader.png`, 세로 390:844 비율) `render.mjs`만 다시 돌리면 돼요. 현재 캡처는 웹 검수 빌드라 토스 컨테이너 상단 바와 상태 표시줄이 없어요.

## 알려진 한계

- 출시 시점의 작품은 12월 눈꽃뿐이에요(1월 붉은 양과 해는 미제작). “달마다 작품으로”는 앞으로의 약속으로 읽힐 수 있어요.
- 15일은 연구용 시각 단계예요. 앱 소개 미리보기와 같은 단계이고, 12월 목표 수치는 미정(`targetDays: null`)이에요.
- 앱인토스 공식 가이드에 따르면 **스크린샷은 선택 제출**이고 직접 제작한 이미지도 허용해요. 등록 시 세로형은 636×1048 PNG 3장 이상, 가로형은 1504×741 PNG 1장 이상이에요. 연출이 실제 기능을 과장하지 않는지 제출 전 확인하고, `screens-only` 보수안을 유지해요. https://developers-apps-in-toss.toss.im/guide/operation/console-workspace.md

## 자동 PNG 제작 (Claude Code 불필요)

GitHub Actions의 **Dajeongrok store screenshot PNGs** 작업은 이 브랜치가 갱신될 때 다음을 실행해요.

1. 실제 React 앱의 가상 일기 검수 화면에서 필요한 화면을 캡처합니다. 실제 Firebase·토스 계정은 사용하지 않아요.
2. 사용자 선택 시안 2 Floating Memories(04 B안)를 렌더링합니다.
3. 636×1048px PNG **4장**을 검사해 'dajeongrok-store-screenshots-floating-memories' Actions artifact로 보관합니다.

- 결과물은 승인 전 검수 자료이며 자동으로 Toss 콘솔에 제출하지 않습니다.
- Linux CI는 ANGLE SwiftShader를 사용하므로 실제 Windows GPU의 그림자·유리 질감과 차이가 없는지 검수 후 선택합니다.
- 검수 기준: docs/qa/store-screenshots-2026-12-09.md.
