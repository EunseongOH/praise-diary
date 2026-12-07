# 칭찬일기 · Praise Diary

> **2026-12-01 출시 상태: NOT READY.** 현재 저장소는 다정록 React/Vite 웹 앱이며 **앱인토스 SDK 3.x와 샌드박스 .ait 번들까지 검수**했습니다. 그러나 **Toss 실제 mTLS 인증·사용자별 클라우드 영구 저장·계정 삭제/복원·개인정보 처리방침/실기기 검수는 아직 미완료**입니다. `npm run check`/Playwright 통과와 앱인토스 실출시는 다릅니다. 실제 사용자 일기를 입력하거나 출시하지 마세요.
>
> 앱인토스 콘솔 등록 초안과 정확한 출시 차단 요건: [등록 내용](docs/launch/01_App_Registration_Copy.md) · [P0 QA 매트릭스](docs/launch/02_P0_QA_and_Release_Gates.md). `npm run audit:ait`로 출고 상태를 확인하고, 실제 승인 전 `npm run audit:ait:strict`는 의도적으로 실패합니다. Vercel 재배포 및 main 병합은 별도 승인 시 진행합니다.

내가 남긴 칭찬이 달마다 텍스트 그래픽으로 자라는 작은 일기. 앱인토스 출시를 목표로 설계하는 **디자인·UX 프로토타입**입니다.

## Claude Code 전체 기능·그래픽·백엔드 작업 (2026-12-01)

- **시작 문서**: [CLAUDE.md](CLAUDE.md)
- **실제 수행할 프롬프트**: [46 Claude Code 통합 검수/개발 지시서](docs/prompts/46_Claude_Code_Full_Product_Graphics_Backend_Audit.md)
- [43 사용자 확정 정책·디자인 결정](docs/handoff/43_Product_Decisions_2026-12-01.md)
- [44 전체 화면/날짜별 글자 눈꽃·모션 QA 매트릭스](docs/handoff/44_Full_Flow_Graphics_QA_2026-12-01.md)
- [45 Toss 인증·Firebase/Supabase 백엔드 보안·비용·이관 준비](docs/handoff/45_Backend_Integration_Security_Cost_2026-12-01.md)
- [47 **기존 Firebase 프로젝트 `dajeongrok-a5f49`와 Claude Code 공식 플러그인/MCP 연결**](docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md) — 아직 Auth/Firestore가 설정됐다는 뜻은 아님.
- **검수 코드 기준**: `fix/ait-snowflake-motion-full-qa` (PR #15), 이번 문서는 별도 Draft PR. `main` 직접 병합 금지.

## 로컬 실행

```bash
npm install
cp .env.example .env.local  # 선택: 2026년 12월 가상 날짜로 시연
npm run dev
```

- TypeScript + React 18 + Vite; 외부 디자인시스템의 룩앤필을 단순 복사하지 않고 공통 토큰과 인터랙션으로 재구성합니다.
- 현재 시연 버전의 기록과 설정은 브라우저 **sessionStorage**에만 보관합니다. Toss 실제 인증·서버 저장·알림 발송은 아직 미연결이며 **SDK 3.x의 테스트용 .ait 번들만** 연결되어 있습니다.
- `.env.local`에 `VITE_DEMO_DATE`를 설정하면 지난달·현재 월·미공개 월을 확인할 수 있습니다. 시연 기록은 **가상 데이터**입니다.
- **2026년 12월 특별 목표 일수는 미확정**이므로 15일 기준으로 임의 표시하지 않습니다.

## 디자인 방향 업데이트 v0.2

레퍼런스 이미지 기준으로 **화면 전체를 한 캔버스로 쓰는 몰입형 다크**를 우선 시안으로 채택했습니다. 기존 흰색 UI + 모서리가 둥근 어두운 그래픽 박스 구성을 폐기했습니다. 그래픽, 상단바, 하단바에 경계가 없어야 합니다. 화이트 테마는 추후 무경계 조건과 대비 요구를 만족할 때 검토합니다. [자세한 결정](docs/spec/14_몰입형_캔버스_디자인결정.md).

## 프리뷰

- `design-preview.html`을 브라우저에서 바로 열면 React 설치 없이 색상·정보 위계의 정적 시안을 확인할 수 있습니다. **실제 앱 동작, 랜덤 추첨, 저장, 토스 연동과는 연결되어 있지 않습니다.**
- [홈 화면 정적 미리보기](docs/previews/home.png) · [도감 2열 미리보기](docs/previews/collection.png) · [꺼내보기 잠금 화면](docs/previews/rediscover-locked.png)

## 문서

- [누적 기획 자료 v1.6](docs/spec/01_서비스_누적_PRD.md)
- [IA 및 서비스 플로우](docs/spec/09_통합_IA_서비스플로우_감사.md)
- [디자인 레퍼런스 비교](design-system/references.md)
- [사용자 제안 색상과 접근성 검증](design-system/color-system.md)
- [사용자 경험 원칙](design-system/principles.md)
- [컴포넌트 인벤토리](design-system/component-inventory.md)
- [UX Writing 기준](design-system/writing.md)
- [실행 범위 및 다음 단계](docs/IMPLEMENTATION_STATUS.md)

## 정적·로직 QA

```bash
npm run check:syntax
npm run check:contrast
npm run test:logic
npm run build  # React 의존성 설치 후 실제 빌드 확인
```

위 아래의 초기 작업 기록은 v0.1 당시 환경 설명입니다. **2026-11-27 PR #15에서는 Node24 GitHub Actions로 타입·브라우저 54건·실제 .ait 번들 및 샌드박스 눈꽃 모션 테스트가 통과**했습니다. 다만 전체 사용자 원문↔그래픽·실기기·서버/인증 검수는 별개이며 아직 미완료입니다.

## 출시 이전 필수 과제

Toss WebView/로그인·동의 검증, 영구 데이터 저장/인증/보안, 일기 작성 유예 유효기간, 저장 실패 재시도, 실제 그래픽 텍스트 파티클 2.5D, 알림 정책 승인, 12월 특별 목표 확정, 실제 기기·키보드·접근성 QA.

## GitHub 접근 권한

GitHub 앱의 선택 저장소 접근 권한이 추가되어 `feat/design-system-prototype` 작업 브랜치와 Draft PR #1로 기획/코드 리뷰를 진행할 수 있습니다. 머지는 사용자가 확인한 다음 진행합니다.

GitHub 저장소는 현재 **공개(Public)** 상태입니다. 실제 칭찬일기 내용·인증키·사내정보는 업로드하지 마세요.


## v0.3 그래픽 성장 및 타이포 체계

- SVG는 아직 고품질 그래픽이 아닌 **규칙 검증용 스터디**. 실루엣의 실제 아래쪽부터 비어 있는 영역을 위로 채우며, 같은 날짜 추가 일기는 높이를 바꾸지 않음. 저장 직후에는 직전 높이에서 새 높이까지 성장 연출.
- 글꼴 후보 `SUIT Variable`, 폰트 스케일·굵기·행간은 `src/styles/tokens.css`에서 관리. 본문/일기 입력 최소 16px. [타이포그래피 명세](design-system/typography.md).
- [그래픽 성장 및 고도화 계획](design-system/graphic-growth.md). 새 시각 아트웍/2.5D/3D 실루엣은 **미착수**. 색 팔레트는 이전 후보 그대로 보류.

## 눈꽃 전용 글자 배치·움직임 연구 (v0.4)

- [눈꽃 아트 모션 비교](snowflake-art-direction-preview.html): 15일 가정 시나리오의 높이·동일 날짜 추가 기록·정적/미세 모션 비교. **최종 아트 및 12월 목표치가 아님.**
- [테마별 글자 배치·모션 정책](design-system/illustration-motion.md): 줄기·가지 로컬 좌표, 회전축, 아트 QA 및 아직 미구현된 사항.
- 현재 1월 붉은 양과 해는 전용 곡선 글자 배치가 미구현된 초안이므로 눈꽃처럼 완성된 모션을 제공한다고 소개하지 않음.

## 그래픽 제스처 업데이트 (v0.6)
- 그래픽 상세 화면에서 확대 버튼·배율 표시·설명 문구 없이 기본 배율로 감상합니다.
- 원하는 경우 **두 손가락으로 확대/축소**, 확대된 상태에서는 손가락으로 위치를 이동합니다.
- 키보드 사용자는 포커스된 아트 영역에서 `+`, `-`, `0`, 방향키를 사용할 수 있습니다.
- [제스처 정책 상세](docs/spec/18_핀치확대_무버튼_제스처_정책.md)
- 실제 Android/iOS WebView 제스처는 실기기 검증이 남아 있습니다.
