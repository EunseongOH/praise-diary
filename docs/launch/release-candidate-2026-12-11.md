# 다정록 출시 후보(.ait) 제작 — 실제 업로드는 운영자가 직접

2026-12-11 기준 새 기능. `audit:ait:strict`는 10개 운영·실기기 출시 차단 항목이 남아 있으므로 **그대로 출시를 차단한다.** 다만 `production_configuration`의 최종 증거는 실제 번들을 만든 뒤에야 확인할 수 있으므로 **후보 빌드와 출시 승인 검사를 분리**했다.

## 번들 종류

| 모드 | Firebase | 테스트 상단 안내 | 공개 약관 URL | 내부 metadata | 목적 |
| --- | --- | --- | --- | --- | --- |
| sandbox | 로컬 QA | 검수 UI | 선택 | sandboxOnly=true | 개발용 |
| live-test | 실제 서버 | 없음(최근 삭제) | 선택 | liveTest=true | 비공개 QA |
| **candidate** | 실제 서버 | **없음** | **필수** | releaseCandidate=true, release=false, doNotSubmit=true | **최종 실기기 검증용** |
| release | 실제 서버 | 없음 | 필수 | release=true, doNotSubmit=false | 모든 strict gate를 통과한 후에만 정식 출시 제출 |

후보와 정식 출시 빌드는 `VITE_LIVE_TEST` 비활성화·Firebase 실서버·약관 URL·QA 코드 제거 설정이 같다. 메타데이터만 달라진다. **후보를 심사용 정식 출시 번들처럼 등록해서는 안 된다.**

## 사전 조건

- 최신 origin/main의 CLEAN 커밋 + 해당 SHA의 CI SUCCESS (스크립트에서 확인).
- 현행 `docs/launch/app-registration.draft.json`의 공개 이용약관/개인정보 처리방침 URL이 실제 HTTPS 페이지와 일치.
- `.env.firebase.local`은 gitignored로 로컬에만 보관. 공개 Firebase 웹 키·앱 ID·프로젝트 ID 등을 기존 live-test와 동일하게 설정. **비밀 인증서/서비스 계정 키는 설정하거나 복사하지 않는다.**
- 기존 `*.ait` 파일을 별도 보관 폴더로 옮겨 단일 번들만 감지하도록 한다. 다른 번들 삭제 금지.
- 빌드 전 `npm run test:ait:candidate` 통과.

## 실행

```bash
git pull --ff-only
npm ci
npm run audit:ait              # 10개 정식 출시 게이트는 계속 보고됨
npm run audit:ait:candidate    # 실제 후보 제작에 필요한 것만 fail-closed
npm run bundle:ait:candidate   # .ait 패키징 + 파일 대조 + secrets 검사
```

성공 시 필수 보고: 새 번들의 **정확한 경로**, 크기, SHA-256, deploymentId, commit SHA, file count, 실제 `dist-ait-unpacked/ait-build.json`의 `releaseCandidate:true` / `liveTest:false` / `release:false` / `sandboxOnly:false` / `doNotSubmit:true`, 실서버 Firebase 프로젝트, 약관 URL, 비밀정보·QA 마커 검사, CI 결과.

`npm run audit:ait:strict`는 여전히 정식 출시 승인을 위한 필수 게이트이다. **검증을 우회하거나 허위로 release=true로 만드는 작업 금지.** 테스트/최종 데이터 생성, 콘솔 번들 업로드, 테스트 링크 발급, 출시 심사 요청, 일반 공개는 이 작업의 범위가 아니다.

실기기에서 사용자 로그인을 통해 저장·복원·계정 간 분리·내비게이션·접근성을 검증한 뒤 남은 차단 조건을 해결하고, **최신 main에서 `npm run bundle:ait:release`를 새로 실행**해 정식 심사 제출용 번들을 생성한다.
