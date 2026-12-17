# P0 장애 경계 테스트 및 P1 진입 안전성 검토 (2026-12-18 KST)

## 범위와 합격 증거
- 기준 커밋 `ebe322368ba83501d8e7f8926028de4201753389`의 [CI 50116217527](https://github.com/EunseongOH/praise-diary/actions/runs/50116217527): browser, Android build, Android real emulator recovery PASS; iOS runner queued then cancelled before any job logs were produced; iOS-only rerun accepted. Pending/cancelled iOS is not counted as success.
- 같은 제품 코드의 [CI 50085878627 attempt 2](https://github.com/EunseongOH/praise-diary/actions/runs/50085878627) 전체 PASS. 서명 iOS native/actual WKWebView bridge 및 Android 실제 recovery 포함.
- 신규 test-only follow-up은 synthetic volatile drivers로 두 저장소 상태를 함께 검증한다. Native UI 및 물리 기기 시험의 대체물이 아니다. 실제 제품 TS/Swift/Java, 기존 저장소, Firebase, Toss 번들을 변경하지 않는다.
- 실행: `node --test native-spike/guest/*.test.mjs`, 44/44 PASS (기존 38 + 신규 6).
- 이번 검수 브랜치는 별도이며 native-spike CI trigger 브랜치를 변경하지 않는다. 필수 iOS run이 끝나기 전 추가 CI를 쌓거나 P1 기능을 연결하지 않는다.

### 추가 synthetic 장애 시나리오
1. pending checkpoint 완료 후 journal 쓰기 전 종료: 자동 재전송 금지, 명시적 재시도에 같은 ID, 정확히 1편.
2. journal commit 이후 ack만 유실: 재기동 후 정확한 payload 확인, 추가 append 없이 해당 초안만 정리.
3. 초안 tombstone 기록 이후 ack 유실: 재기동하면 초안 없음, 저장 일기 1편 및 원본 seed 보존.
4. journal 쓰기 실패: 대기 초안 보존, 다른 일기 및 첫 기록 원본 불변.
5. 첫 기록 CAS 성공 후 ack 유실 + journal 불가: 첫 기록 확인과 journal 준비를 구분, 이후 journal에 정확히 1편 복사.
6. 동일 ID에 다른 payload: 저장 충돌, 초안 삭제 거부, 기존 기록/원본 불변.
- 위 테스트는 실제 draft/first-record/journal/product-session pure coordinator를 사용하나, UI boot의 분기/OS 파일 I/O는 별도 native test 대상이다. test 안에서 확인된 exact payload에 대해서만 clear(confirmed=true)를 호출.

## P1 수정/삭제/휴지통 사전 검토 — 구현 승인 아님
운영 main의 [draft-api.mjs](https://github.com/EunseongOH/praise-diary/blob/main/backend/drafts/draft-api.mjs#L552-L651) 읽기 전용 검토: 개별 삭제는 expectedRevision + ownerEpoch/contentEpoch의 transaction으로 항목을 7일 trash에 옮기고 index/edit draft를 삭제한다. 복원은 같은 ID/날짜 및 revision 증가, purgeAt 경계 이후 거부. purge가 진행 중일 때 복원 금지. 전체 삭제는 contentEpoch를 먼저 증가시켜 오래된 요청을 막는다. [types.ts](https://github.com/EunseongOH/praise-diary/blob/main/src/data/types.ts) 및 [store.ts](https://github.com/EunseongOH/praise-diary/blob/main/src/data/store.ts)에서 revision 및 artworkExcluded 개념 확인. **운영 정책 자체는 변경하지 않는다.**

### 핵심 함정
QA v1은 first-record vault를 보존하고 journal.open()이 seed를 매번 멱등 append / exact assertion한다. 따라서 첫 기록을 journal에서만 수정하거나 삭제하면 기존 seed와 충돌하거나 다음 실행에서 되살아날 수 있다. 원본 vault 본문을 무기한 보존하는 overlay만으로 휴지통 영구 제거를 달성할 수도 없다. v1의 append-only 안전 계약을 제자리에서 바꾸지 않는다.

### 권장 설계 (P0 종료 후 별도 QA 버전)
1. 버전이 명시된 독립 v2 authoritative journal/record lifecycle, immutable entry ID, revision, owner/content generation; 일기/수정 초안/휴지통 상태를 한 트랜잭션 또는 durable intent + 멱등 재개로 처리.
2. 기존 v1 QA record의 비파괴 copy/read-back 검증, ID/날짜/내용 대조 및 durable migration receipt; 이후 기존 first-record seed의 자동 재생성 금지(명시적 version gate와 읽기 경계). 이전 버전에서 다시 열 때 임의 초기화/자동 복사 금지. 이행 중 장애에 대해 old source를 무조건 삭제하지 않음.
3. 삭제는 expectedRevision 확인 + 휴지통 이동 + 해당 수정 초안 폐기 + 활성 목록/작품에서 제거를 같은 commit으로. 삭제 뒤에는 late edit/retry를 거절. 복원은 동일 ID·날짜, revision 증가, 만료/삭제 진행 중에는 불가, 중복 복원 금지.
4. 7일 만료 시 휴지통 및 연결 기록을 논리적으로 영구 제거하고, 이전 first vault나 이행 보관 파일/임시 데이터에 해당 일기 본문이 남아 되살아나지 않도록 별도 검증. 저장소/키/백업 정책 확정 전 암호화된 옛 데이터의 물리적 삭제를 보장했다고 주장하지 않는다.
5. 전체 삭제/탈퇴 같은 전역 조작은 별도 단계. 기존 운영의 epoch fence와 일치시키고, 늦은 비동기 요청이 신규 데이터까지 삭제하거나 과거 데이터를 복원하지 않는지 테스트.
6. 작품은 활성 기록만 사용하되 artworkExcluded/해당 월 마감 정책을 유지. 같은 날짜에 남은 다른 일기가 있는지에 따라 성장 일수 재계산. 이미 해제된 꺼내보기 등 기존 영속 권한을 단순 기록 수 변화로 되돌리지 않는다.

### P1 시작 전에 확인할 기준
- 최신 P0 iOS gate 확인, 애매한 응답 유실 native 검증 추가 계획.
- 첫 기록 수정/삭제/복원, 7일 정확한 경계, 동일 날짜 여러 편, 수정 중 삭제, stale revision, 중복/응답 유실, 마이그레이션 도중 process death, 영구 제거 후 재접속 및 이전 저장소 열기, 원본 보존과 신규 권한 격리.
- 계정 연결/Firebase 운영 연동/앱인토스 배포는 범위 밖. 가상 데이터와 새 테스트 앱에서만 별도 구현·검증.
