# 운영 Functions 업데이트 계획 (2026-12-08)

## 1. 배포본과 main의 차이 (읽기 전용 조회)

| 항목 | 운영(`dajeongrok-a5f49`) | main `6ba83bc` | 차이 |
|---|---|---|---|
| Functions | tossAuth·diaryApi·dailyCleanup, 서울, 2026-12-05 16:23 UTC 배포(커밋 859150b) | 같은 3개 | **diaryApi·dailyCleanup 코드만 다름** |
| Firestore Rules | ruleset `ea1dbf3c…`(2026-12-04) | `backend/firebase/firestore.rules` | **바이트 단위 동일** |
| 색인 | entries·entryIndex(entryDate↓, createdAt↓, __name__↓) READY, trash.purgeAt READY | `firestore.indexes.json` | 동일, 검색 쿼리에 필요한 색인 이미 READY |
| 비밀값 | TOSS_MTLS_CERT·KEY, AUTH_UID_PEPPER (Secret Manager) | 같은 이름 | 변경 없음 |
| 최대 인스턴스 | diaryApi 10, tossAuth 5, dailyCleanup 1 | 같음 | 비용 상한 유지 |

859150b → main의 서버 코드 변경(`backend/drafts`, `backend/functions/index.mjs`):
1. `POST /archive/search` 추가(PR #35·#36): 호출당 문서 읽기 최대 3,000, 사용자당 분당 20,000, 인스턴스당 동시 4건. 검색어는 본문에만 실리고 로그·저장 안 함.
2. 탈퇴 기록 보관 183일 → **90일**(PR #45). 기존 기록의 `retentionUntil`은 바꾸지 않음(새 탈퇴부터 적용).
3. 꺼내보기: 다른 기기에서 지운 일기를 뽑았을 때 재시도(PR #36 후속).

4. **CORS 허용 Origin 추가**: 운영값은 `https://dajeongrok.private-apps.tossmini.com`(QR 테스트)뿐이었다. 정식 출시 Origin `https://dajeongrok.apps.tossmini.com`(앱인토스 공식 문서, SDK 3.1.0 이상)을 더한다. 빠지면 정식 앱의 모든 서버 요청이 CORS로 막힌다. Origin은 인증 수단이 아니며 토큰 검증은 그대로다. 값은 gitignore된 `backend/.env.dajeongrok-a5f49`에만 둔다.

데이터 구조 변경·마이그레이션 없음. 새 코드는 기존 문서를 그대로 읽는다.

## 2. 배포 범위

`firebase deploy --only functions:dajeongrok --project dajeongrok-a5f49` (tossAuth 코드는 바뀌지 않았지만 같은 codebase로 함께 다시 배포될 수 있다. 동작 변화 없음). Rules·색인·Auth·비밀값은 배포하지 않는다.

## 3. 배포 전 확인

- Emulator: `npm run test:firebase`, `npm run test:draft-sync`, `npm run test:auth`(검색 예약·환급 SRCH 포함).
- 비용: 검색은 위 상한 안에서만 읽는다. 최대 인스턴스 수는 그대로다.
- 백업: PITR은 꺼져 있다(켜면 비용 발생, 승인 필요). 이 배포는 데이터를 쓰거나 바꾸지 않으므로 데이터 백업은 필요 없다. 코드 롤백은 아래 4.

## 4. 롤백

859150b에서 `backend/`를 꺼내 같은 명령으로 다시 배포한다.

```sh
git worktree add ../rollback-859150b 859150b
cd ../rollback-859150b/backend && npm ci && cd ..
npx -y firebase-tools@15.37.0 deploy --only functions:dajeongrok --project dajeongrok-a5f49
```

## 5. 배포 후 스모크(로그인 없이 가능한 것)

- 세 함수 모두 ACTIVE, 새 리비전 생성.
- 인증 없는 요청은 경로와 관계없이 401(인증 검사가 경로 판단보다 먼저다). 검색 경로의 존재는 Emulator 테스트와 실기기 검색으로 확인한다.
- 실제 토스 로그인·검색·저장은 토스 앱의 비공개 실서버 테스트 번들(가상 일기만)로 사용자가 확인한다.

## 6. 실행 결과 (2026-12-08 08:30 UTC, 브랜치 커밋 280879f)

| 항목 | 결과 |
|---|---|
| 배포 | diaryApi `diaryapi-00003-gif`, tossAuth `tossauth-00003-yek`, dailyCleanup `dailycleanup-00003-tad` — 모두 ACTIVE |
| 이전 리비전(롤백 기준) | diaryapi-00002-duk, tossauth-00002-xes, dailycleanup-00002-nud (커밋 859150b) |
| ALLOWED_ORIGINS | `https://dajeongrok.apps.tossmini.com,https://dajeongrok.private-apps.tossmini.com` |
| CORS 사전 요청 | 정식·QR Origin 204 + 허용 헤더, 외부 Origin 403 |
| 인증 없는 요청 | `/archive/search`·`/account` 401, tossAuth 빈 요청 400 |
| 최대 인스턴스 | 10/5/1 유지 |
| 경고 | Artifact Registry 정리 정책 없음 → 컨테이너 이미지가 쌓이면 소액 월 비용. 정책 설정은 별도 승인 항목 |
| 데이터·Rules·색인·Auth | 변경 없음 |
