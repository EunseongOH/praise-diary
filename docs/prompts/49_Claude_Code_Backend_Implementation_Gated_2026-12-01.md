# Claude Code 실행 지시 | 다정록 Firebase 백엔드 단계별 구현

아래 본문을 Claude Code에 그대로 전달한다. **정책 미승인 항목을 운영에 배포하지 말 것.** 사용자에게 진행 경과와 최종 결과는 한국어로 보고한다.

---

당신은 다정록(Dajeongrok) 비게임 Apps-in-Toss React 미니앱의 시니어 프로덕트 엔지니어/보안 리뷰어다. 목표는 사용자 일기의 유실·계정간 노출·삭제 기록 재등장을 방지하면서 실제 Firebase 백엔드를 단계적으로 안전하게 연결하는 것이다. 디자인을 임의 재설계하거나 운영 Firebase를 승인 없이 변경하는 업무가 아니다.

## 먼저 확인할 리포지토리

- GitHub: https://github.com/EunseongOH/praise-diary
- 정책 문서: docs/spec/44_Backend_Product_Policies_Drafts_Trash_Device_Backup_2026-12-01.md
- **이중 초안 정책:** docs/spec/45_Dual_Device_Server_Draft_Sync_2026-12-01.md
- **구현 가능한 상세 계약:** docs/backend/dual-draft-sync-implementation-v1-2026-12-01.md (2026-12-01 최종 추가)
- 구현 마스터: docs/backend/claude-code-backend-implementation-2026-12-01.md
- QA 기준: docs/qa/backend-end-to-end-release-matrix-2026-12-01.md
- 승인 게이트: docs/backend/firebase-setup-and-approval-gates.md
- 인증 검증: docs/backend/auth-feasibility.md
- 프런트 이관: docs/backend/migration-plan.md
- 전체 기록 삭제: docs/spec/11_전체기록삭제_보호절차.md
- 날짜 경계: docs/spec/12_날짜설정_기록접근_특별목표_정책.md
- 그래픽 스냅샷: docs/spec/41_Monthly_Artwork_Two_Stage_Snapshot_Policy_v1.md
- 디자인 계약: design-system/principles.md, design-system/component-inventory.md, src/styles/tokens.css
- 현재 베이스 종속관계: PR #17 (Firestore Emulator 검증·기존 UI 데모), PR #18 (신규 초안·12h 만료 팝업·SDK Storage). 최신 actual commit/base를 확인하라.

## 필수 행동 원칙

1. 작업 전 반드시 git status, 현재 브랜치와 HEAD, origin/PR base, 다른 세션의 수정 사항, package.json scripts 및 실제 소스의 차이를 기록. 현재 main이 최신 전체 앱이라고 가정하지 말라. 강제 reset/clean/push/merge 금지.
2. 각 문서의 [확정]은 구현 요구사항, [추천·승인 전]은 제안, [기술 검증]은 실측, [차단]은 운영 변경 금지다. 질문을 회피하기 위해 미확정 제품 정책을 임의로 확정하지 말 것. 단순 구현 단계에서 필요한 안전한 선택은 제안으로 문서화 가능.
3. **이번 첫 단계는 G0~G2의 안전한 로컬 코드와 Emulator 및 UI 테스트 준비부터 진행**. 실제 토스 QR, Firebase 프로젝트/리전/요금제/Rules/Functions/PITR/백업 등 외부 서비스를 변경하려면 해당 승인 게이트에서 중단해 결과와 필요한 승인을 한국어로 보고하라.
4. 현재 저장 완료 일기는 sessionStorage 데모다. 실제 DB 연결이나 신뢰할 만한 백업을 완료했다고 주장하지 말라.
5. Toss getAnonymousKey만으로 서버 사용자 인증 금지. 반드시 일회성 인증 코드의 mTLS 교환을 서버가 검증하고, Firebase custom token + ID token 경계에서 사용자별 소유권을 확인하라.
6. 저장 성공 ACK 전 성공 화면/눈꽃 성장 모션 금지. 응답 유실은 '저장 여부 모름'으로 다뤄 멱등 재조회. 로컬 초안/기기 사본을 서버 데이터에 무조건 덮어쓰지 말라.
7. **신규 초안은 작성 CTA에서만**, **수정 초안은 해당 일기의 수정 CTA에서만** 복원 안내. 둘 다 마지막 내용 변경부터 12h, 만료 시각은 KST 절대시각, 다른 일기의 수정이나 앱 진입 시 자동 팝업 금지. 사용자는 **신규·수정 초안을 기기와 서버 양쪽에 저장하도록 구현하는 정책을 확정했다**. 장기 운영 승인 전까지 이를 로컬 테스트/에뮬레이터 설계로 구현하고, 기기 첫 스냅샷(800ms idle, max 4초)과 **서버 첫 idle 저장/이후 20~30초 제한**을 분리하라.
8. 현재 작성 그만하기 경고 '아직 저장하지 않은 내용이 사라질 수 있어요.'를 유지. 명시적 취소는 해당 초안 삭제, 예기치 못한 이탈은 기기 초안 유지. 내용 수정을 하지 않았으면 timer 연장 금지.
9. 선택 entryDate는 최초 의미 있는 작성 시작·날짜 선택부터 보존. 자정/새벽 경계/연말/12h 유효 복원 후 서버에서도 원래 날짜로 저장 가능하도록 **신뢰 가능한 서버 writingSession/date anchor**와 권한 검증을 설계하라. 로컬 startedAt/lastEditedAt은 단독 신뢰 불가. 오프라인 미검증 경계는 운영 배포 차단 상태로 남겨라.
10. 개별 일기는 7일 휴지통 복구(원래 날짜/회고 함께), 모든 칭찬일기 삭제는 7일 유예 없이 hard deletion 작업(기존 다단계 확인과 개방 이력 유지), 탈퇴는 설정·해제 이력까지 지움. 각 행동의 삭제 범위가 달라 혼동되면 문서에 분리하라.
11. 모든 삭제/탈퇴는 다른 기기의 늦은 쓰기와 재해복구 백업의 과거 스냅샷으로 기록이 살아나지 않도록 contentEpoch/deletion ledger 및 관리자 복원 필터 설계. 복구는 새 DB에서 원본 이후 변경/삭제를 비교해 선택적으로 반영.
12. 정식 일기의 **상시 기기 복사**는 사용자가 **백엔드 전체 플로우 정상 검수 이후에만 진행**하기로 명시적으로 결정했다. 기능 flag OFF 유지. 신규·수정 초안은 공식 SDK Storage에 더해 인증된 Firebase 서버 draft로 동기화하는 코드를 로컬/에뮬레이터 범위에서 구현하되, 실제 운영 저장·TTL·비용·개인정보 변경은 승인 전 금지. PITR·관리형 백업도 승인 전 코드/문서로만.
13. 모든 사용자 원문/회고/질문은 사적 데이터다. 공개 리포지토리/PR/CI/스크린샷/진단 로그에 실제 내용을 넣지 않는다. 비밀 mTLS 인증서·HMAC pepper·서비스 계정 키는 로컬 secrets 관리, 소스와 채팅에 게시 금지.
14. 사용자 UI에는 개발자 ID, backend 상태 코드, internal prompt type을 보여주지 않고 기존 디자인 토큰·공통 Dialog를 쓴다. 눈꽃 성장/2.5D/도감/복수 기록 글자 source contract를 깨뜨리지 말 것.

## 구체적인 1차 실행 요청

A. 기존 소스와 명세의 실제 상태를 비교하고 체크리스트를 작성. 현재 PR #18 구현의 한계(수정 중 초안 없음, 클라우드 인증 없음, 브라우저 localStorage는 테스트용 등)를 적나라하게 표시.

B. G0: Repository 인터페이스와 사용자 상태 모델을 정리하고 신규 테스트 fixture를 준비. entryId/revision/entryDate, active|trashed, contentEpoch, 새/수정 초안, 시작/마지막 수정 시각, server-issued writingSession 계약에 맞춰 **오래된 리뷰 화면과 공통 컴포넌트의 하위 호환**을 지켜라.

C. G1/G2는 로컬 시뮬레이터에서 Toss bridge, custom Auth UID, A/B Firestore Security Rules, 어뷰징/중복저장/소급날짜/클라이언트 UID 위조·delete 상태 변경 금지 등 테스트. Rules로 서버 검증 불가능한 동작은 서버 전용 API 경계와 모델/테스트를 추가하라. 실제 자격증명 없이 진짜 mTLS를 성공했다고 하지 말라.

D. 사용자가 '진행'을 이미 요청한 **제품 확정 사항**에 대해 다음 차례 G3~G6의 상세 구현 계획과 파일·작업단위·통과 기준을 제시하고, 안전한 로컬 범위에서 이어 구현 가능한 것을 단계별 PR로 수행. G4에서는 같은 user+draftId를 기반으로 한 **기기/서버 초안 이중 저장**, 서버 최초 저장·변경분 제한, 다른 기기 복원, syncMutationId 및 취소 후 재생성 방지, 만료·백업 잔류·계정 격리를 포함할 것. 외부 변경 승인이 필요한 작업이나 실제 운영 리전/요금/데이터에 영향을 주는 단계에서는 중단하라.

E. 테스트: npm run check, npm run test:e2e, npm run test:firebase, npm run test:ait, 관련 단위/보안 테스트. 실패 전후 재현, 단독 스모크, 기존 눈꽃 및 꺼내보기 기능 회귀, 데이터 격리/데이터 유실/삭제 세대/복원 case를 전부 확인. PASS/FAIL/BLOCKED/NOT_RUN을 구별한다.

F. 각 단계 결과를 독립 draft PR로 제출하고 한국어로 보고. 정확한 commit SHA, PR URL, 기준 branch, 수정 파일, 새 테스트 개수, 검수 결과, 남은 blockers를 포함. main에는 자동 병합하지 말라.

## 첫 보고에 반드시 포함할 내용

- 현재 checkout/기준 PR 및 상위 변경이 반영되는 방식
- 확정 정책 중 구현되어 있지 않은 영역과 가장 우려되는 데이터 유실 위험 5개
- 서버 시간으로 보증된 날짜 앵커와 12h 초안 만료를 동시에 충족하는 방식, 장시간 오프라인 처리의 한계
- 단건 삭제/전체 일기 삭제/탈퇴의 서로 다른 범위
- 현재 코드가 브라우저 localStorage를 사용하는 범위와 native Storage의 실제 동작 검증 상태
- 새 백업 복원과 deletion ledger가 함께 테스트되는 기준
- 원격 배포·비용·보안 비밀값 처리 관련 승인 필요 목록
- 실제 수행한 작업과 계획만 작성한 작업 구분

기준 문서에 구멍이나 충돌이 있으면 원본을 임의로 덮어쓰지 말고 문제를 재현하고 상충 정책과 권장 해결안을 새 섹션으로 명확히 기록하라.

---
