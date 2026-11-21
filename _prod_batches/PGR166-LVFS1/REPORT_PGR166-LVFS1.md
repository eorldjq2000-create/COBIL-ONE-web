# REPORT_PGR166-LVFS1

## 1. §1 실패하는 시험 먼저 확인 (`route.leavepg.test.ts`)
- 실행: `npx vitest run src/app/api/approval/approve/route.leavepg.test.ts` → **exit 1** (`5 failed | 2 passed (7)`)
- 실패 요약:
  - `휴가신청서 CREATE 는 410 LEAVE_MOVED_TO_PG, 서비스 호출 0회` — `expected 200 to be 410`
  - `LeaveRequests 의 PROCESS 는 410, 처리·회수·재상신 0회` — `expected 200 to be 410`
  - `LeaveRequests 의 RESERVE 는 410, 처리·회수·재상신 0회` — `expected 200 to be 410`
  - `LeaveRequests 의 WITHDRAW 는 410, 처리·회수·재상신 0회` — `expected 500 to be 410`
  - `LeaveRequests 의 RESUBMIT 는 410, 처리·회수·재상신 0회` — `expected 500 to be 410`

## 2. 바꾼 파일별 줄 수 변화 (`owns` 범위 내)
| 파일 | 변화 | 비고 |
| --- | --- | --- |
| `src/lib/hr/leaveMoved.ts` | 신규 | 공용 410 `LEAVE_MOVED_TO_PG` 응답 헬퍼 |
| `src/app/api/hr/leave/route.ts` | `+2 / -3` | `hrService` import → `leaveMovedResponse`, 저장 2줄 → 410 응답 |
| `src/app/api/hr/leave/route.test.ts` | `+15 / -41` | it 4번 410 단언으로 교체 |
| `src/app/api/hr/leave/adjust/route.ts` | `+3 / -39` | `logWORMEvent`/`FieldValue` 제거 → `leaveMovedResponse`, 저장·WORM → 410 응답 |
| `src/app/api/hr/leave/adjust/route.test.ts` | `+7 / -4` | it 1-1번 410 단언으로 교체 |
| `src/app/api/hr/hrWriteSplit.routes.test.ts` | `+4 / -3` | `#29 leave/adjust POST` canWriteHR 단언 410으로 교체 |
| `src/app/api/hr/leave-policy/route.ts` | `+3 / -34` | `logWORMEvent`/`FieldValue` 제거 → `leaveMovedResponse`, 저장·WORM → 410 응답 |
| `src/app/api/hr/leave-policy/route.test.ts` | `+8 / -7` | 정상 변경 요청 it 410 단언으로 교체 |
| `src/app/api/approval/approve/route.ts` | `+6 / -0` | `leaveMovedResponse` import 및 `LeaveRequests`/`휴가신청서` 410 가드 추가 |
| `src/app/api/approval/approve/route.leavepg.test.ts` | 신규 | 옛 결재 휴가 410 회귀 시험 7개 |

## 3. 바꾼 `it` 4개의 옛 제목 → 새 제목
| 파일 | 옛 제목 | 새 제목 |
| --- | --- | --- |
| `src/app/api/hr/leave/route.test.ts` | `4. 정상 신청 시 화이트리스트 필드만 전달하여 requestLeave 1회 호출 및 200 반환` | `4. 정상 신청(dry_run 아님)은 저장하지 않고 410 LEAVE_MOVED_TO_PG, requestLeave 0회` |
| `src/app/api/hr/leave/adjust/route.test.ts` | `1-1. 개인 canViewHR: true -> 조정 허용 201 및 DB 쓰기 1회` | `1-1. 개인 canViewHR+canWriteHR: 권한 검사는 통과하지만 PG 이관으로 410, DB 쓰기·WORM 0회` |
| `src/app/api/hr/hrWriteSplit.routes.test.ts` | `#29 leave/adjust POST: canViewHR 403 & 0 write / canWriteHR 201 통과` | `#29 leave/adjust POST: canViewHR 403 & 0 write / canWriteHR 는 권한 통과 뒤 410(PG 이관) & 0 write` |
| `src/app/api/hr/leave-policy/route.test.ts` | `정상 변경 요청 시 정책을 저장하고 WORM 감사를 기록한다` | `정상 변경 요청은 저장하지 않고 410 LEAVE_MOVED_TO_PG, 저장·WORM 0회` |

## 4. `verify` 실행 결과 (exit 0)
- `npx vitest run ...` (10개 파일): **Test Files 10 passed (10) / Tests 56 passed (56)**
- `npx tsc --noEmit -p tsconfig.json`: **PASS (exit 0)**
- `node scripts/harness/line-guard.mjs`: **PASS** (200줄 초과 파일 0, 기준선 0)
- `node scripts/harness/error-leak-guard.mjs`: **PASS** (94, 기준선 94)
- `node scripts/harness/test-collection-guard.mjs`: **PASS** (미수집 4개, 기준선 4개)
- `npm run lint`: **PASS** (`errors=0 warnings=217 max=220`)
