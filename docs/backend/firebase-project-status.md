# Firebase 프로젝트 실제 상태 (2026-12-01)

프로젝트 `dajeongrok-a5f49`를 **읽기 전용**으로 확인했다. API 활성화, DB 생성, 요금제 변경, 앱 등록, 배포는 하지 않았다.

- 도구: `firebase-tools 15.37.0`. 모든 조회에 `--project dajeongrok-a5f49 --non-interactive`를 붙였다. 프로젝트 목록 조회는 예외이며, 결과에서 이 프로젝트만 골라 출력했다.
- `firestore:databases:list`와 `functions:list`는 실행하기 전에 CLI 소스의 관련 코드를 살펴봤고, API를 켜는 호출은 찾지 못했다.
- 로그인 계정과 다른 프로젝트의 정보는 기록하지 않았다.

| 항목 | 상태 | 근거 |
|---|---|---|
| 프로젝트 접근 | **EXISTS** | `projects:list`: ID 일치, 표시 이름 `dajeongrok`, `ACTIVE` |
| Web App(등록된 앱 전체) | **MISSING** | `apps:list` 성공, 결과 0개 |
| Firestore API | **MISSING** | `firestore:databases:list` 403: 사용한 적이 없거나 꺼져 있음 |
| Firestore DB·리전 | **UNKNOWN** | API가 꺼져 있어 조회할 수 없음. 리전을 정하기 전에 다시 확인해야 함 |
| Firestore Rules·색인·데이터 | **UNKNOWN** | 위와 같음 |
| Functions | **UNKNOWN** | `functions:list` 실패, 원인이 표시되지 않음. "없음"으로 판단하지 않음 |
| Authentication | **UNKNOWN** | 조회하지 않음 |
| Storage | **UNKNOWN** | 조회하지 않음 |
| 요금제(Spark/Blaze) | **UNKNOWN** | 조회하지 않음 |
| Hosting | 기본 사이트 이름만 확인 | `projects:list`의 리소스 정보. 배포 여부는 조회하지 않았고, 사용할 계획도 없음 |

## 도구 연결

| 항목 | 상태 |
|---|---|
| Firebase CLI 로그인 | **PASS** (사용자가 직접 로그인) |
| Claude Code 공식 플러그인 `firebase@firebase` 1.0.0 | **PASS** (설치됨, 수동 MCP 중복 등록 없음) |
| Firebase MCP로 프로젝트 ID 대조 | **NOT_RUN** (Claude Code를 다시 시작해야 도구가 나타남) |

다시 시작한 뒤 MCP의 **조회 도구만** 사용해 `UNKNOWN` 항목을 확인한다.
