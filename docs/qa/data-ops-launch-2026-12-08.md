# 운영 데이터 정합성·계정 격리·보관·비용·동의 버전 검수 — 2026-12-08

대상: 운영 프로젝트 `dajeongrok-a5f49`. 운영 DB에는 **읽기만** 했고, 일기 텍스트 필드(`body`·`title`·`referencePrompt`)는 요청하지 않았다(Firestore `runQuery`의 `select`로 메타데이터만). 사용자 ID는 해시로만 기록했다. 운영 DB에 테스트 기록을 쓰는 검사는 실행하지 않았다(아래 NOT_RUN).

## 1. 운영 Firestore 정합성 (읽기 전용 스캔, 2026-12-08)

| 항목 | 값 |
|---|---|
| 사용자 | 1 (uid 해시 `dcbd64`, 세대 g0) — 운영자 테스트 계정 |
| entries / entryIndex | 3 / 3 — 같은 ID, entryDate·revision 일치, ownerId = 경로 uid, 필수 필드(ownerId·entryDate·revision·createdAt) 모두 있음 |
| trash / reflections | 0 / 0 |
| drafts / writingSessions / operations | 0 / 6 / 4 |
| artworkSeen | 3: `first-visit`, `home-hint`, `entry-intro`(12월) — 첫 만남·12월 소개 완료가 계정에 기록됨 |
| userLifecycle | 1, active |
| 이상 항목 | **0** (색인 누락·고아 색인·날짜/수정번호 불일치·휴지통 중복·고아 마음·reflectionCount 불일치·purgeAt≠삭제+7일·정리 누락 모두 0) |

## 2. 저장·수정·재시도·삭제·복원·탈퇴 (Emulator, 실제 서버 코드와 Rules)

| 요구 | 근거 테스트 | 결과 |
|---|---|---|
| 저장 시 entries·entryIndex 같은 ID 생성 | `firestore.spec` 'a saved and edited diary…', draft-api DD-15, 운영 스캔 | PASS |
| 수정 시 본문·revision 일관 갱신, 바뀐/지운 일기 덮어쓰기 거부 | DD-15, DD-08/09/15 | PASS |
| 응답 유실 후 재시도해도 1개 | DD-13(API·화면 모두), RATE-04, CLOSE-A | PASS |
| 삭제 → 휴지통(마음 포함), 7일 후 복원 불가·파기 | DEL-01/TRASH-01, TRASH-02, TRASH-03, REAL-01/02 | PASS |
| 복원 시 일기·마음 복귀 | TRASH-01, REAL-01 | PASS |
| 초안과 저장된 일기 중복 없음 | DD-02/06('초안은 일기가 아니다'), 커밋 시 초안 원문 제거(`withoutText`) | PASS |
| 모두 삭제·탈퇴 시 데이터 삭제, 이전 토큰 무효 | REAL-04, WD-01..10, AUTH-GEN, DD-21 | PASS |
| **운영 서버에서 테스트 기록으로 같은 흐름** | 테스트용 토스 계정 또는 custom token 필요 — 서비스 계정 서명 권한 사용이 이 세션에서 차단됨 | **NOT_RUN** (실기기 시나리오로 대체, 최종 보고) |

## 3. 계정 격리

| 요구 | 근거 | 결과 |
|---|---|---|
| B·로그아웃·익명 사용자가 A의 문서를 get/list/create/update/delete 불가 | `firestore.spec` Rules 테스트(Emulator), 운영 Rules = 저장소 Rules(바이트 동일, 2026-12-04 ruleset `ea1dbf3c`) | PASS |
| 초안·세션·영수증·계정 정보는 본인도 직접 접근 불가(서버만) | `firestore.spec` 'closed paths…' | PASS |
| 계정 전환 시 이전 계정 화면·초안·작품·검색 결과 즉시 제거 | DD-20, SRCH-20/21/22, REDISC-09, 'sign-out and account switch' | PASS |
| 같은 토스 계정 = 같은 Firebase UID(세대별) | `auth.spec` 'Toss code → mTLS → custom token…', AUTH-GEN | PASS (Emulator) |
| 실제 두 토스 계정·기기 변경·완전 종료 후 복원 | 실기기 | NOT_RUN |

## 4. 첫 만남·이달의 작품 소개 상태

`docs/qa/entry-flow-2026-12-08.md` ENTRY-01~06, INTRO-07 모두 PASS. 운영 계정에도 `artworkSeen` 3건이 기록돼 있어 서버 계정 기준 저장이 실제로 동작함을 확인했다. 소개 도중 종료 시 기록 안 함(마칠 때만 기록), 기기 변경·재설치는 서버 기록으로 유지.

## 5. 보관·정리

| 항목 | 결과 |
|---|---|
| 휴지통 7일 | PASS — purgeAt = 삭제 + 7일(코드·TRASH-02), 운영 휴지통 0건 |
| dailyCleanup | PASS — Scheduler ENABLED, 매일 04:30 KST. 실행 기록: 12/5 설정 중 403 2회 → 12/5·12/6·12/7·12/8 매일 200 |
| 초안 12시간 | **PASS (2026-12-08 TTL 적용, 사용자 승인)** — 12시간 뒤 반환·복원·저장 거부는 서버 검증 그대로(DD-19). 버려진 초안 문서는 Firestore TTL(`drafts.expiresAt`, 14:09 UTC ACTIVE)이 삭제: 공식 문서상 보통 만료 후 24시간 이내. 적용 전 운영 drafts 0건(잘못 지워질 기존 초안 없음). 저장·취소된 초안(본문 없음)도 같은 기한으로 지워지며 앱 동작은 같음(DD-19b). 운영 검증은 아래 10 |
| writingSessions·operations | 저장마다 1건씩 쌓이고 지우지 않음. 원문 없음(날짜·수정번호·영수증). 탈퇴 시 계정째 삭제. 비용 영향 미미(아래) |

## 6. 로그 노출 (최근 7일, 세 함수, 170건 — 내용은 출력하지 않고 패턴만 집계)

| 패턴 | 건수 |
|---|---|
| Bearer/JWT 토큰 | 0 |
| `"body"`·`"title"` 필드 | 0 |
| 인증서·개인키 문자열 | 0 |
| 'Authorization' | 2 — Cloud Run의 "인증 헤더 없음" 안내(12/5 Scheduler 설정 중) |
| ERROR | 4 — 12/5 스모크 테스트의 잘못된 JSON(`xxxxxxxxxx`, `not json`)을 프레임워크가 앞부분과 함께 기록. 앱은 이후 `application/vnd.dajeongrok+json`을 써서 프레임워크가 본문을 해석·기록하지 않음. 이후 0건 |

## 7. 개인정보 안내 버전

| 항목 | 결과 |
|---|---|
| 운영 서버 안내 버전 | `2026-12-draft` (`backend/functions/index.mjs` `NOTICE_VERSION`) |
| 첫 저장 전 안내, 확인 전 원문 서버 전송 없음 | PASS — PRIV-02/03/05/06/07/08, 서버 428 |
| 공개 문안과 버전 일치 | **BLOCKED** — 처리방침 최종본 미확정. 공개 시 `NOTICE_VERSION`을 공개본 날짜로 바꿔 Functions 재배포 → 모든 사용자가 다음 저장 전 1회 다시 확인(작성 중인 글은 유지, `notice_required` 문구) |
| 보관 기간 문안 ↔ 서버 | 7일·90일·30일 로그·초안 12시간(복원)과 TTL 삭제(보통 만료 후 24시간 이내) 일치. 처리방침 초안에 두 시점을 구분해 적음 |
| 조회·수정·삭제·탈퇴 기능 ↔ 약관 설명 | 일치(열람·수정·삭제·휴지통 복구·모두 삭제·탈퇴 모두 앱에 있음) |

## 8. 인프라 설정

| 항목 | 결과 |
|---|---|
| Functions | diaryapi·tossauth·dailycleanup `-00003`, 1 vCPU·256MiB, 동시 80, 최소 0·최대 10/5/1 |
| Artifact Registry 정리 정책 | **적용** — KEEP 최신 3개(현재+롤백 2개), DELETE 30일 경과(KEEP 우선). 적용 시점 삭제 대상 0. 현재 153.7MB(무료 0.5GB 이내) |
| API 키 | Firebase가 Firebase API 27종으로 제한해 둠. 웹사이트(Referer) 제한은 토스 WebView의 Referer 전송을 실기기로 확인하기 전에는 걸지 않음(로그인 차단 위험) |
| 예산 알림·장애 알림 | **없음** — 알림 정책·수신 채널 0. 예산은 결제 계정 권한 필요 → 사용자 작업. 예산 알림은 알림일 뿐 요금을 막지 않는다 |
| Auth | Firebase Auth(Identity Platform 아님), 공급자 없음, custom token만 → 로그인 요금 없음 |

## 9. 사용자당 읽기·쓰기와 월 비용 추정

측정값(Emulator, FETCH-01~13): 시작 = 이번 달 일기 수×2 + 5, 꺼내보기 첫 회 = 전체 일기 수 + 2(이후 2), 전체 목록 한 쪽 = 60, 검색은 서버가 읽음(호출당 최대 3,000), 도감 = 색인 + 작품 있는 달 본문. 초안 서버 저장은 입력 중 최대 25초마다.

가정(활성 이용자 1명/월): 실행 30회, 새 일기 20편+수정 2회(편당 초안 저장 3회), 꺼내보기 5·목록 4·검색 3·도감 2회, 누적 일기 60편. 모든 가입자가 이만큼 쓴다고 가정한 **상한**이다.

| 사용자당/월 | 값 |
|---|---|
| Firestore 읽기 | 약 2,300 (실행 840, 저장 530, 꺼내보기 310, 목록 240, 검색 210, 도감 160) |
| Firestore 쓰기 | 약 270 |
| Functions 요청 | 약 180 |
| 저장 용량 | 약 0.17MB(일기·색인·세션·영수증) |

단가: Cloud Billing Catalog API의 공식 SKU(USD, 2026-12-08 조회).
- Firestore 서울: 읽기 $0.38/백만, 쓰기 $1.15/백만, 삭제 $0.13/백만, 저장 $0.192/GiB·월. 무료: 하루 읽기 5만·쓰기 2만·삭제 2만·저장 1GiB.
- Cloud Run 서울(Tier 2, 요청 기반): CPU $0.0000336/vCPU·초, 메모리 $0.0000035/GiB·초, 요청 $0.40/백만(200만 무료).
- 로그 저장 50GiB 무료 후 $0.50/GiB. Artifact Registry 0.5GB 무료 후 $0.10/GB·월. Scheduler 결제 계정당 3작업 무료.

함수 비용은 요청당 0.2초를 동시 처리 없이 따로 과금한다고 보고, Cloud Run 월 무료 사용량은 빼고 계산한 상한이다.

| 월 활성 이용자 | Firestore | Functions | 로그·AR·Scheduler·Auth | 합계(USD/월, 상한) |
|---|---|---|---|---|
| 100 | $0 (무료 한도 내) | ≈ $0.1 | $0 | **≈ $0.1** |
| 1,000 | ≈ $0.3 | ≈ $1.2 | $0 | **≈ $1.5** |
| 10,000 | ≈ $10.7 (읽기 8.2 + 쓰기 2.4 + 저장 0.1) | ≈ $12.4 | ≈ $0 (+ 인터넷 전송 수 달러) | **≈ $25** |

불확실한 가정: 실제 이용 빈도, 함수 처리 시간·동시성(동시 처리되면 함수 비용은 줄어듦), Cloud Run 무료 사용량의 서울 적용, 인터넷 전송량. 실제 비용은 운영 1~2주 뒤 결제 보고서로 다시 확인한다. 운영 서버에 부하를 주는 측정은 하지 않았다.

## 10. 초안 TTL 적용과 운영 검증 (2026-12-08, 사용자 승인)

| 단계 | 결과 |
|---|---|
| 적용 전 읽기 | `drafts` 컬렉션 그룹 0건(모든 상위 경로). `expiresAt`은 서버가 `Date`로 써서 Timestamp. 색인 제외는 이미 운영에 적용(저장소와 같음). 다른 TTL 정책 없음 |
| 갱신 기준 | `putDraft`가 받아들인 수정마다 `expiresAt = 서버 시각 + 12시간`. 재전송·같은 내용·조회는 늘리지 않음(DATEWIN-21, DD-13) |
| 다른 컬렉션 영향 | 없음. TTL은 컬렉션 그룹 `drafts`만. `writingSessions.expiresAt`(세션 기록, 원문 없음)은 대상 아님. 초안 문서에는 하위 컬렉션 없음 |
| 적용 | Firestore Admin API `fields.patch`, `updateMask=ttlConfig`만(색인 설정 그대로). 14:05 UTC 요청 → 14:09 UTC `ACTIVE`. Rules·색인·데이터 변경 없음. 저장소 `firestore.indexes.json`에 `"ttl": true` 기록(다음 색인 배포가 TTL을 지우지 않게) |
| 삭제 후 앱 동작 | DD-19b(Emulator): 만료 초안이 지워진 뒤에도 조회는 `expired`, 수정·시작·저장 모두 `expired`. 저장 완료 뒤 지워져도 재시도는 같은 영수증, 일기 1편 |
| 운영 실검증 | 사용자 경로 밖의 테스트 전용 문서 2개 `qaTtlProbe/ttl-20261208/drafts/{expired,live}`(가상 문장). 결과는 아래 |
| 운영 API의 복원 차단 | NOT_RUN — 실서버 API 호출에는 토스 로그인 토큰이 필요(이 세션에서 서명 차단). 운영 함수는 저장소 코드와 같은 이미지(`-00003`)이며 차단 로직은 Emulator에서 PASS |
| 백업 | PITR 꺼짐, 백업 일정 없음. 삭제 뒤 기본 버전 보존 1시간(운영자만 조회) |
| 결과: 이미 만료된 probe | **PASS**. 삭제 확인. 지표 `ttl_deletion_count` 1건(17:48~17:49 UTC), `ttl_expiration_to_deletion_delays` 13,055.6초(약 3시간 38분) |
| 결과: 만료 전 probe(만료 17:11 UTC) | **PASS**. 만료 전(15:31 UTC) 존재해 조기 삭제가 없었다. 만료 후 TTL이 삭제했다: 2026-12-09 03:20 UTC 확인 때는 존재, 03:30 UTC 확인 때는 없음. 만료 후 약 10시간 10~20분으로, 공식 기준(보통 24시간 이내) 안이다. 두 probe 모두 TTL이 지워서 운영에 테스트 문서가 남지 않았다 |

**비용:** TTL 삭제는 일반 문서 삭제로 과금된다(서울 $0.13/백만, 하루 2만 건 무료). 초안 문서는 자리(`new-current`, `edit-{일기}`)마다 1개를 덮어쓰므로 이용자당 하루 1~3건. 1만 명이면 하루 1~3만 건 → 무료 한도를 넘는 날이 있어도 월 $0.12 이하(상한 90만 건 × $0.13/백만).
**모니터링:** Cloud Monitoring 지표 `firestore.googleapis.com/document/ttl_deletion_count`(TTL 삭제 수), `firestore.googleapis.com/document/ttl_expiration_to_deletion_delays`(만료→삭제 지연). 콘솔: Firestore → Time-to-live에서 정책 상태. 남은 만료 초안 수는 읽기 전용 스캔(본문 제외)으로 확인.
