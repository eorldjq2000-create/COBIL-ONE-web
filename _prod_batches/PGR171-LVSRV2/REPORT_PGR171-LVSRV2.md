# REPORT_PGR171-LVSRV2

## 1. 수정한 파일 목록 (`owns` 범위 내)

| 파일 | 변경 내용 |
|---|---|
| `tests/pg/pg_leave_settings_repair.test.ts` | §0 깨진 방식 행 + 원장 있는 회사의 방식 복구 PUT(200) 및 이후 방식 변경(409) 시험 추가 |
| `src/server/hr/leave/saveSettings.ts` | §0 `modeBroken && current.mode === 'OFF'` 인 경우 잠금 검사(`LEAVE_MODE_LOCKED`) 우회 |
| `tests/pg/pg_leave_balance.test.ts` | §1 취소된 원장 행 제외 및 근태 엔진 잔여(`readLedgerBalances`) 일치 시험 추가 |
| `src/server/hr/leave/balance.ts` | §2 원장 조회(`leave_ledger`)에 `AND cancelled_at IS NULL` 추가 |
| `src/server/hr/leave/ledgerBalances.ts` | §3 근태 엔진 잔여 조회 함수 `readLedgerBalances` 신규 작성 (법정 정책은 `readLeaveBalance` 값 사용, `e.branch_id IS NOT DISTINCT FROM l.branch_id` 조건은 `branch_id = NULL` 원장 행 누락 방지를 위해 제외) |
| `src/app/api/v2/engines/attendance/leave-balances/route.ts` | §4 `readLedgerBalances` 호출로 위임 |
| `src/server/hr/leave/withdraw.ts` | §5 본인 철회 조립 함수 `withdrawMyLeaveRequest` 신규 작성 |
| `src/app/api/v2/hr/me/leave-requests/[id]/cancel/route.ts` | §5 `withdrawMyLeaveRequest` 호출로 위임 |
| `REPORT_PGR171-LVSRV2.md` | §6 작업 결과 보고서 작성 |

## 2. `verify` 실행 결과 (exit code: 0)

- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_balance.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pg_leave_self_requests.test.ts tests/pg/pg_leave_cancel_lock_order.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_accrual_closing.test.ts tests/pg/pg_leave_settings_repair.test.ts`: **8 passed (8), 35 passed (35)**
- `npx tsc --noEmit -p tsconfig.json`: **exit 0**
- `node scripts/harness/line-guard.mjs`: **PASS** (200줄 초과 파일 0, 기준선 0)
- `node scripts/harness/error-leak-guard.mjs`: **PASS** (매치 94, 기준선 94)
- `npm run lint`: **PASS** (errors=0, warnings=217, max=220)

## 3. §3·§5 이름 차이 여부

- `readStatutoryPolicies` 반환 필드(`monthly`, `annual`), `balanceSchema` 필드(`employee_id`, `leave_policy_id`, `as_of`), `RouteContext['memberId']` 모두 PLAN.md 와 동일하여 추가 형 이름 조정 없음.

## 4. 남은 막음

| 남은 것 | 파일:줄 | 기다리는 일 |
|---|---|---|
| 엔진 잔여는 원장 행이 있는 법정 정책만 돌려준다(행 없는 법정 정책은 예전처럼 없음) | src/server/hr/leave/ledgerBalances.ts | 엔진 소비 화면이 생길 때 |
| 방식 행이 깨져 OFF 로 읽히는 원장 있는 회사는 복구 PUT 한 번에 아무 방식이나 고를 수 있다(원래 방식 기록이 없음) | src/server/hr/leave/saveSettings.ts | 설정 복구 화면(H 화면 세션)이 원래 방식을 안내할 때 |
