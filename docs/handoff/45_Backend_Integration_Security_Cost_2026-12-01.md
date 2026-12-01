# 다정록 — 서버 인증·영구 저장·비공개 사용자 데이터 연결 준비 명세

> 2026-12-01. **설계·구현 순서와 출시 안전 게이트**, 현재 실제 클라우드 미연결. Firebase 또는 Supabase 어느 쪽도 이 문서 때문에 자동 선정·계정 생성·유료 플랜 개설·배포하지 않는다.
>
> **2026-12-01 업데이트:** 사용자가 Firebase 프로젝트 `dajeongrok-a5f49`를 생성함. Claude Code의 Firebase 플러그인·MCP 실제 연결과 기존 프로젝트 읽기·에뮬레이터·승인 절차는 **`docs/handoff/47_Firebase_Existing_Project_Claude_Code_Setup_2026-12-01.md`**를 먼저 참조. Firestore·Auth 등의 실제 활성 여부는 확인되지 않았으며, 프로젝트 생성과 서비스 구축 완료는 별개다.
>
> 사전: `docs/spec/38_Backend_Privacy_Cost_Architecture_v0.1.md`, `39_Backend_Provider_Decision_Firebase_D1_Supabase_v0.1.md`, `40_Service_Wide_Data_Access_and_Backend_Decision_v0.2.md`, `41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md`, `42_Portable_Data_Repository_and_Toss_Auth_Verification_v0.1.md`. 이전 Claude 작업에서 SDK 지원과 가격이 바뀌었을 수 있으니 **2026-12 최신 공식 문서·변경 로그·콘솔을 실확인**.

## 0. 변하지 않는 선택 기준

- 다정록 MVP는 **혼자 쓰는 매우 비공개 일기**의 유용성 검증. 실 사용자 데이터를 안전하게 보존하고 기기 변경에도 복원할 수 있어야 함. 원문은 **서버가 소유자별로 보호하는 유일한 정본**, 로컬은 일시 초안과 선택적 비밀 보호 캐시.
- 지금은 공유/친구/연인 공동 작성 구현 금지. 다만 데이터 이관을 위해 stable entry ID와 canonical owner UID, revision/date/artworkKey를 보존.
- **공급자 중립 `DiaryRepository` 계약**을 UI의 유일한 API 경계로 유지. Firestore/Supabase SDK를 홈/도감/작성/꺼내보기에 직접 분산 호출하지 않는다.
- **현재 조건부 1순위이자 이미 프로젝트만 생성한 실 구현 후보는 `dajeongrok-a5f49`의 Firebase Auth Custom Token + Firestore Standard 서울(생성 시 지역 확인) + 최소 Toss mTLS 인증 브리지**. 이유: 소유자별 보안 규칙, 서울 리전, MVP 사용량에 따른 과금, 간단한 운영. 하지만 Toss 실제 인증 가능/예상 read 비용/해외 정보처리/Rules 검증 전 **최종 확정 금지**.
- 대안 Supabase PostgreSQL/RLS: 향후 공유·분석/조인/관계형 모델에 유리. 이미 Supabase 경험이 있는 개발자에게 익숙. 무료 플랜 제한/휴면·Pro 비용과 읽기·egress 패턴까지 비교. Firebase Auth JWT의 **Supabase third-party auth** 유지 방식은 공식 지원(프로젝트·role claim·issuer/audience 확인)하므로 DB를 나중에 옮기더라도 stable UID/레코드 ID가 유지되도록 설계.
- Cloudflare D1 SQL 초안은 **사용자 선택 안 된 비교 연구**. 한 번에 세 백엔드 구현 금지.

## 1. 실제 현재 저장소에서 시작할 코드

| 구현 위치 | 현재 수준 | Claude Code의 해야 할 일 |
|---|---|---|
| `src/data/access/contract.ts` | `DiaryRepository` 인터페이스 | 변경 전 실제 화면 필요 메서드·오류/로딩/취소/범위 계약 조사, 테스트 first |
| `src/data/access/memoryRepository.ts` | 사용자별 **모의 테스트** | 테스트 fixture로 유지, 운영 DB로 위장 금지 |
| `src/data/access/cachedRepository.ts` | 월별 메모리 캐시·중복 요청 단일화 | auth session epoch, stale async response, write invalidation, user change, cache keys 검수 |
| `src/data/access/providerCodecs.ts` | Firestore 문서 ↔ Postgres 행 형식 매핑 | 실제 adapter와 roundtrip 테스트; codec 소유권 확인은 서버 권한 **대체 불가** |
| `src/data/access/tossSessionClient.ts` | Toss 일회성 코드 POST 추상화 | 실제 Apps-in-Toss SDK3에서 비게임 지원 확인 후 연결 |
| `backend/auth/toss-anonymous-bridge.mjs` | 서버 실패-폐쇄형 interface/mocks | 실제 서버 mTLS 인증서·토스 anon-key/exchange의 요청/응답 검증과 오류·재사용 처리 |
| `backend/auth/verified-user-id.mjs` | HMAC-SHA256 안정적 의사 UID | 서버 보안 비밀키 관리·app ID scope·UID 호환성·회전/매핑 절차 |
| `backend/firebase/firestore.rules` | **미배포 초안** | Firestore Emulator rules tests + 실 DB staging A/B 교차접근 테스트 필요 |
| `src/data/store.ts`, `src/screens/App.tsx` | **sessionStorage 실제 앱 연결** | 인증된 Repository로 교체, 서버 저장 성공한 뒤에만 모션; 로컬 초안은 복원 안전 검토 |
| `src/graphics/artworkRegistry.ts` | 월별 렌더러 플러그인 | 서버에서 코드 내려받지 말고 승인된 빌드 key/version만 사용 |
| `docs/launch/app-registration.draft.json` | Toss 콘솔 정보/차단 게이트 | 인증/영구 저장/기기 QA 통과 전 release true 금지 |

## 2. 우선 구현 순서 — '개인정보 P0'가 모든 화면 기능보다 먼저

**Gate A — Toss 인증 실환경 PoC (글 저장 전):**
1. 등록된 비게임 appName=dajeongrok, SDK3, 최신 지원 토스 앱 버전, 허용 Origin, WebView 테스트 QR 환경 확인.
2. 앱에서 **User.createAnonymousKeyAuthCode() 지원 여부를 실 SDK에서 확인** 후 일회성 코드 전송. **getAnonymousKey() 문자열이나 클라이언트가 보낸 userId만을 권한 증명으로 받으면 즉시 FAIL**.
3. 자체 HTTPS 서버는 인증 코드를 서버-서버 mTLS 인증서로 Toss의 공식 교환 API에 전달, 반환된 검증 subject를 서버 비밀키 HMAC-SHA256(+app scope)로 canonical UID 생성. 인증서 개인키·HMAC pepper·서비스 계정은 **서버 secret**, 공개 GitHub/WebView/CI 산출물에 절대 저장하지 않음.
4. 코드 누락·변조·만료·재사용, 세션 중 사용자 변경, Origin 위조, rate limit, 재시도/일시 장애의 **fail-closed** 동작 검증. Origin/CORS는 CSRF 보조 수단일 뿐 **사용자 인증 아님**.
5. Firebase 선택 시 서버 Firebase Admin **createCustomToken(uid)** 발급 → WebView **signInWithCustomToken** → 인증된 Firebase ID token → Firestore Security Rules. Custom Token을 Firestore bearer로 직접 쓰면 안 됨.
6. 탈퇴/연결 해제·기기 변경·토스 계정 동일성·서버 부팅/인증서 교체는 실환경에서 확인. **실 SDK/인증서 없다면 fake/live 구분하고 Gate A BLOCKED**, backend 테스트 코드는 mock과 에뮬레이터까지만 구현.

**Gate B — 최소 실제 데이터 모델과 소유권:**
- 사용자: canonical UID, 버전, 설정(boundaryHour/reducedMotion/rediscoverUnlockedAt/firstSeen), 보유/탈퇴 상태, 필요 최소 metadata.
- 일기: 안정적인 UUID `id`, owner UID, `entryDate`(service day), `createdAt/updatedAt`(UTC), body, nullable title/referencePrompt, `revision`; **같은 owner+entryDate를 unique로 묶지 않음**.
- 마음 덧붙이기: reflection UUID, **owner UID + 존재하는 같은 owner의 diary entry ID**를 확인. 원본 삭제 시 연계 삭제/정책에 맞는 익명화.
- 월별 작품: artworkKey/version, monthly recorded day count 및 **실제 입력 revision/hash**; draft/published 테마 release. 사용자가 첫 달에 아트 선택 가능한 확장 데이터 구조를 지원하되 선택 UI는 현재 MVP에서 만들지 않음.
- UserMonthArtworkSeen(월별 작품 새달 첫 소개 여부); 첫 앱 소개 상태; 개인 설정; 사용자 그래픽 제안(실제 접수 구현된다면 rate limit).
- Snapshot metadata: owner+month+artworkKey+rendererVersion+stage(milestone/final)+sourceRevision+mediaKey, 상태/유효성; **공개 버킷/Firestore Base64 이미지 금지**.
- 목록/연간 index: `EntryIndex`에는 title/body/선택 질문이 없음, 날짜·id·revision·reflectionCount만. 각각의 원문은 **특정 월/특정 상세에서만** 필요할 때 로드.

**Gate C — 보안·동시성 테스트:**
- Firestore Rules 또는 Supabase RLS로 A가 B의 모든 entry/reflection/setting/snapshot/idea를 GET/LIST/CREATE/UPDATE/DELETE 불가능하게. 로그인 전 접근 불가. 서버 관리자 메서드 우회 검증.
- Firestore 보안 규칙 테스트는 **Firebase Emulator Suite** 및 실제 테스트 project 두 계정. 문서 형태 검증·최대 길이·revision 이전값·createdAt 보존/UTC·entryDate 합법성, 임의 owner 변경 차단. Query shape 및 list 권한(문서 권한만으로 쿼리 가능한지) 함께.
- Supabase 선택 시 RLS **모든 public/exposed 테이블**, authenticated TO만으로 인가 불충분, `USING`/`WITH CHECK` 둘 다 ownership 검사, update에는 select 정책도 필요. security-definer/public RPC·storage bucket·view security_invoker·service_role 클라이언트 유출·JWT role app_metadata 검수.
- 두 기기/두 탭 동시 수정 시 `expectedRevision` 충돌·중복 request idempotency·삭제 경쟁·늦게 도착한 캐시 응답 guard. 실패한 쓰기를 **성공 애니메이션으로 표시하면 P0**.
- 사용자 A → B 계정 전환시 in-memory caches, worker snapshots, IndexedDB(미도입이면 없음), 전환 전 DOM/RAF·스냅샷·진입 이력 완전 분리. debug 샘플과 실데이터 절대 섞이지 않음.
- 일기 원문은 console/logging/analytics/URL/오류 telemetry에 남기지 않음. 민감한 개인 기록이 API 응답 외에 노출되는 public URL·개발자 도구 객체·서버 로그 검사. **'암호화'라는 마케팅 문구를 근거 없이 붙이지 말 것**.

**Gate D — 실제 앱 Repository 연결:**
- 사용자 인터페이스는 **loading/error/offline/timeout/conflict/reauth/deleted/empty**를 실제로 처리. 저장 중 불필요한 중복 버튼 비활성화, 서버 확정 시점에만 정식 저장 완료/성장 모션/잠금 해제/스냅샷 생성.
- 편집·삭제 후 홈/달력/도감/월 상세/꺼내보기/연도 인덱스/스냅샷 등 **같은 원본 sourceRevision으로 무효화**. 마음 덧붙이기 추가·수정·삭제는 작품 입력 revision이 바뀌지 않아 불필요한 Canvas 재렌더 방지.
- 미저장 초안은 앱 종료·WebView 세션 소실·날짜 경계에 안전하게 유지해야 하지만 **개인 일기 원문을 무조건 로컬 영구 저장하는 정책은 아님**. OS private storage/보호 방법과 XSS·자동 삭제 검수 후 저장 방식 선택. 안전한 저장 불가 시 유실 위험을 UI로 관리.
- **실제 Toss QR 환경**에선 주소·알림·Native NavigationBar, safe-area, 시스템 뒤로가기/닫기, 외부 폰트·CORS·오프라인 검수. 현재 SDK QA 빌드가 돌아간다고 영구 저장의 출시 품질이 보장되지는 않음.

## 3. Firestore 비용/읽기 예산과 캐시 설계

- **홈·달력·현재 월 상세·저장 후**는 동일 월 1회 read와 memory cache를 공유. 보이는 월 하나만 요청. 불필요한 탭 전환·포커스 복귀에서 재요청 안 함(명확한 stale policy/TTL과 새 저장 invalidation).
- **아카이브 목록**은 20~30편 cursor page, 무한 스크롤 시 그 페이지만, 전체 검색은 원문 로컬 전량 다운로드를 기본으로 하지 않음. 검색 범위·서버 검색 별도 도입 시 개인정보 및 비용 검토.
- **도감 2열 카드**는 month summary/thumbnail key·writtenDays/entryCount/revision만. 지난 3년의 원문을 목록 렌더를 위해 다운로드하지 않음. 카드에는 정적 압축 아트/빈달 또는 상태를 표시, 상세 클릭에서만 해당 월 본문 로드.
- 사용자 기록의 미리보기/기기 캐시는 외부 공개 URL, 공유 공용 브라우저 저장소 및 로그로 누출되지 않아야 함. 계정별 namespace+epoch, 전환시 초기화/파기. 새 월 생성/삭제 시 지연 응답이 오래된 cache를 되살리면 결함.
- 초기 실측 KPI: 홈 진입 문서 reads, 홈↔달력↔도감 화면당 reads, 사용자당 하루 평균/상위 95% reads/writes, snapshot bytes, 동기화 실패율, 읽기/저장 지연, 비용 상한 경고. **Firestore의 50,000 reads/day 무료 구간은 전체 프로젝트 공유이므로 방어/관측 설계가 우선**; 현재 최신 과금 공식 표와 리전을 확인.
- 비용 절약 목적만으로 위험한 영구 로컬 원문 저장이나 무단 클라이언트 캐시를 채택하지 않음.

## 4. 2단계 작품 캐시 구현 조건

- `targetDays`가 실제 운영 확정이고 최초 `beforeDays < targetDays && afterDays >= targetDays`일 때만 milestone. 12월 `targetDays:null`에서는 **보류**, 연구 15일 fixture 사용 금지.
- 해당 월 마지막 날짜가 **서비스 today/yesterday에서 둘 다 빠진 이후**, 아직 저장 중/오프라인 경계 유예가 없다면 monthCloseEligible. 사용자 03:00 설정이면 1월 2일 오전 3시 이후 등; 자정 경계이면 오전 0시 이후. 서버 귀속 날짜로 검증.
- 최종 원문 revision이 달라졌으면 정착 아트 snapshot final, 같으면 milestone 이미지 재사용. **과거 수정/삭제** 때 final/milestone에서 삭제된 텍스트의 캐시가 남아있으면 즉시 무효화·안전한 빈 상태.
- 정적 저용량(예시 320~384px WebP quality 0.7~0.8)은 **가상 데이터로 실제 품질·크기 확인 후 채택**. 사용자 선택 여부 없이 도감 이미지가 외부 사이트에 공개되면 안 됨. Storage 선택은 보안 검증 후; 우선 메모리.
- Flutter/React Native로 재구축 금지. 이미 Apps-in-Toss React/Vite SDK3 WebView가 있으므로 기존 그래픽 계약을 활용.

## 5. 공급자 최종 선택과 이전 가능성 결정 게이트

1. 실제 Toss SDK 인증 PoC 성공과 Firebase Custom Token 발급/클라이언트 sign-in 시험.
2. **A/B 두 사용자**의 소유자별 Firestore Rules/RLS 일기·회고·캐시 분리 테스트 성공.
3. 실제 10/100/1000문서 가상 계정에서 홈/도감/아카이브 읽기 비용과 첫 콘텐츠 지연 실측. 최신 Firebase/Supabase 요금·무료 사용량·프로젝트 휴면/백업·해외 처리 확인.
4. Firebase를 먼저 채택하더라도 canonical UID/entry UUID/revision/timestamps/date/rendererVersion 유지, JSON/CSV 내보내기 및 Postgres import 역변환 실험. 필요시 **Firebase Auth를 유지하며 Supabase third-party 인증** 사용 가능(공식 문서의 role='authenticated' custom claim, issuer/audience 방어).
5. 최종 선택 전에 **DB provider를 둘 다 실제로 만들고 유료 플랜을 개설하지 않음**. 사용자가 쓰던 Supabase에 대한 친숙함은 고려하지만 데이터·비용·권한 시험 없이 Firebase로 단정도 금지.

## 6. Claude Code가 만들어야 할 산출물/QA

- `docs/backend/auth-feasibility.md`: 공식 SDK3 인증 함수/앱 지원 여부, Toss mTLS 입력·출력 스키마, PoC 실환경 결과/차단 이유.
- `docs/backend/provider-decision-2026-12.md`: Firebase vs Supabase **실측 가정과 비용/신뢰성/개인정보** 비교표, 최종 선택이 필요한 지점의 미정 상태.
- 테스트 가능한 provider adapter + Error UX. 실 계정 없는 경우 mock/staging으로 구현하고 실제 인증 성공 주장하지 않음.
- Firestore Emulator Rules tests(또는 Postgres RLS SQL tests), 두 사용자 A/B 격리, revision conflicts, offline/retry/re-auth, 삭제·캐시·기기변경·snapshot invalidation.
- `docs/backend/migration-plan.md`: provider-neutral canonical export/import, UID mapping/pepper rotation, cutover/rollback, 소유자별 백업·파기·이관 검증.
- `docs/qa/full-flow-backend-matrix.md`: 항목별 PASS/FAIL/BLOCKED/NOT_RUN/근거 (테스트 명령, 커밋, 링크). 운영 자격증명 없는 실기기/실서버 테스트는 **BLOCKED**, mock 테스트를 PASS로 대체 금지.

## 외부 공식 확인 자료
- Apps-in-Toss SDK와 익명 인증 코드: https://techchat-apps-in-toss.toss.im/t/anonkey/5263
- Firebase Custom Token: https://firebase.google.com/docs/auth/admin/create-custom-tokens
- Firebase Firestore Security Rules: https://firebase.google.com/docs/firestore/security/get-started
- Firebase 무료 사용량: https://firebase.google.com/docs/firestore/quotas
- Supabase Firebase Auth third party: https://supabase.com/docs/guides/auth/third-party/firebase-auth
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase changelog: https://supabase.com/changelog
