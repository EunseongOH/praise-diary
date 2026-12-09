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

## 7. 2차 업데이트 (2026-12-09, main `174474c` = PR #56)

범위: 문의 API(PR #55)와 정리 작업 격리·문의 알림 로그(PR #56). **diaryApi·dailyCleanup만** 배포. tossAuth·Rules·Auth·비밀값은 그대로 두었다.

| 순서 | 내용 | 결과 |
|---|---|---|
| 사전 | 운영 함수 -00003(ACTIVE), 정리 대상 0건(휴지통·문의·탈퇴·이벤트·계정), 컬렉션 그룹 문의 쿼리 FAILED_PRECONDITION(색인 없음) | 확인 |
| 1. 색인 | Admin API `fields.patch`(`updateMask=indexConfig`)를 두 필드에만 적용. `supportTickets.expiresAt`: 기존 컬렉션 색인 3개 유지 + 컬렉션 그룹 ASC 추가. `supportTickets.message`: 색인 제외(자유 입력 본문, entries.body와 같은 방식) | 21:51 UTC 요청 → 4개 READY. 문의 정리 쿼리 정상(0건). `drafts.expiresAt` TTL ACTIVE 유지 |
| 2. 배포 | `firebase deploy --only functions:dajeongrok:diaryApi,functions:dajeongrok:dailyCleanup --project dajeongrok-a5f49`, main 174474c 깨끗한 작업 트리에서 실행 | diaryApi `diaryapi-00004-vok`, dailyCleanup `dailycleanup-00004-haz`, tossAuth `tossauth-00003-yek` 그대로 |
| 3. 설정 | 서비스 계정 `dajeongrok-functions`, 최대 인스턴스 10/5/1, ALLOWED_ORIGINS 정식·QR 두 개, tossAuth 비밀값 3개, 스케줄 `30 4 * * *` Asia/Seoul ENABLED | 변경 없음 |
| 4. 스모크 | CORS 사전 요청: 정식·QR Origin 204, 외부 Origin 403. 인증 없는 `GET/POST /support`·`/account`·`/archive/search` 401 | PASS |
| 5. 정리 실행 | 스케줄 작업을 1회 수동 실행(정리 대상 0건 확인 후) | HTTP 200, `{"trash":0,…,"support":0,"failed":[]}` |

롤백
- 코드: Cloud Run 트래픽을 `diaryapi-00003-gif`·`dailycleanup-00003-tad`로 되돌리거나, main `3e2aaa0`에서 같은 명령으로 다시 배포한다. 되돌리면 `/support`는 404가 된다(앱의 문의 화면만 실패, 일기 기능 영향 없음).
- 색인: `supportTickets.expiresAt`을 컬렉션 색인 3개로, `message`를 ASC/DESC/CONTAINS로 `fields.patch`한다. 데이터 변경은 없다.

남은 확인: 실제 토스 로그인 상태에서의 문의 접수·조회·타 계정 차단은 실기기 테스트 번들로만 확인할 수 있다(NOT_RUN).

## 8. 3차 업데이트: dailyCleanup만 (2026-12-09, main `a0eda37` = PR #59)

변경: 문서 하나의 오류가 같은 종류의 나머지 정리를 멈추지 않게 했고, 실패와 결과를 구조화 로그(JSON 한 줄)로 남긴다. diaryApi는 이 코드를 호출하지 않으므로 배포하지 않았다.

| 단계 | 근거 | 결과 |
|---|---|---|
| 사전 | Rules `ea1dbf3c`(2026-12-04) 그대로, `drafts.expiresAt` TTL ACTIVE, `supportTickets.expiresAt` 색인 4/4 READY, 복합 색인 2개 READY, 정리 쿼리(읽기 전용) 모든 종류 0건·오류 없음 | PASS |
| 배포 | `firebase deploy --only functions:dajeongrok:dailyCleanup --project dajeongrok-a5f49`, main a0eda37 깨끗한 작업 트리 | `dailycleanup-00005-bay`. diaryApi `-00004-vok`, tossAuth `-00003-yek` 그대로. 서비스 계정·최대 인스턴스·Origin·tossAuth 비밀값·스케줄(`30 4 * * *` Asia/Seoul) 변경 없음 |
| 스모크 | CORS 정식·QR 204, 외부 403. 인증 없는 `/support`·`/account`·`/archive/search` 401 | PASS |
| 정리 0건 실행 | 스케줄 작업 수동 실행 | HTTP 200, jsonPayload `{"message":"cleanup",…,"support":0,"failed":[]}`. **실행 경로만 확인한 것이며 삭제 검증은 아니다** |
| 실제 삭제 | 전용 테스트 계정 `qa-cleanup-probe-20261209`의 가상 문의 2건(`qaProbe: true`, 본문은 출력·로그 없음): 만료 1건, 6시간 뒤 만료 1건. 생성 직후 운영 문의는 이 2건뿐 | 실행 결과 `support: 1`, `failed: []`. 만료 문서는 삭제(404), 만료 전 문서는 남음 → **PASS** |
| 재실행 | 같은 작업 다시 실행 | `support: 0`. 만료 전 문서 그대로 → 중복 처리·잘못된 삭제 없음 **PASS** |
| 정리 | 남은 테스트 문서 1건은 직접 삭제 | 운영 문의 0건. 테스트 데이터 남지 않음 |
| 오류 로그 | 배포 이후 함수 ERROR 로그 | 0건 |

롤백: Cloud Run 트래픽을 `dailycleanup-00004-haz`로 되돌리거나, main `174474c`에서 같은 명령으로 다시 배포한다. 데이터 변경은 없다.

미검증(BLOCKED): 실제 토스 로그인 계정으로 한 일기 저장·재실행 복원·문의 접수. 함수 코드는 배포본을 내려받아 main `174474c`와 비교했다(줄바꿈 외 동일: `GET/POST /support`, 작품 제안, `support_received` 로그 포함). 실제 요청은 테스트 번들 `20261209-12`를 실기기에서 실행해야 한다.
