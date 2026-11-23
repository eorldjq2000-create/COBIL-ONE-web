# REPORT_PGR172-LVSRV3

## 1. 수정한 파일 (`owns` 범위 안)
- `tests/pg/pg_leave_balance.test.ts` (§0 PGR171 보정: 지점 시드 `env.seed.branchAId` 적용)
- `src/server/hr/leave/ledgerBalances.ts` (§0 `AND e.branch_id IS NOT DISTINCT FROM l.branch_id` 복구)
- `tests/pg/pg_leave_holiday_lock.test.ts` (§1 `afterLeaveTransition` LeaveRuntime 주입 시험 추가, §5 `runLeaveAccrual` 인자 객체화)
- `src/server/hr/leave/snapshot.test.ts` (§1 `SNAPSHOT_COLS` 14열 순서 검증 추가)
- `src/server/hr/leave/balance.ts` (§2 `JudgeOptions` → `LeaveRuntime`)
- `src/server/hr/leave/accrual.ts` (§3 `writeCompanyAccruals`/`runLeaveAccrual` `LeaveRuntime` 단일 객체 주입, §6 `SNAPSHOT_COLS` 및 `LEAVE_ATTENDANCE_EFFECTIVE_FROM` 상수 사용)
- `src/server/hr/leave/requestRules.ts` (§4 `bucketFor`/`assertSubmittable`/`applyApproval`/`afterLeaveTransition` `LeaveRuntime` 주입 지원, 기본값 `LIVE`)
- `src/server/hr/leave/snapshot.ts` (§6 `SNAPSHOT_KEYS`/`SNAPSHOT_COLS`/`snapshotValues` 단일 소스화)
- `tests/pg/pg_leave_accrual_cron.test.ts` (§5 `writeCompanyAccruals`/`runLeaveAccrual` 인자 객체화)
- `tests/pg/pg_leave_judgement_snapshot.test.ts` (§5 `writeCompanyAccruals` 인자 객체화)
- `tests/pg/pg_leave_accrual_closing.test.ts:23` (§6b `writeCompanyAccruals` 인자 `{ effectiveFrom: ON, holidays: okFetcher }` 객체화)

## 2. `verify` 실행 결과 (exit 0)
- `npx vitest run src/server/hr/leave/snapshot.test.ts src/server/hr/leave/grants.test.ts src/lib/hr/leaveAttendanceGrants.test.ts`: **PASS** (3 files, 28 tests)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_holiday_lock.test.ts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_judgement_snapshot.test.ts tests/pg/pg_leave_attendance_input.test.ts tests/pg/pg_leave_accrual_closing.test.ts tests/pg/pg_leave_balance.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pg_leave_request_rules.test.ts tests/pg/pg_leave_self_requests.test.ts`: **PASS** (9 files, 54 tests)
- `npx tsc --noEmit -p tsconfig.json`: **PASS** (exit 0)
- `node scripts/harness/line-guard.mjs`: **PASS** (200줄 초과 0, 기준선 0)
- `node scripts/harness/error-leak-guard.mjs`: **PASS** (94, 기준선 94)
- `npm run lint`: **PASS** (errors=0 warnings=217 max=220)

## 3. 남은 것
| 남은 것 | 파일:줄 | 기다리는 일 |
|---|---|---|
| saveLeaveSettings 의 startedOn 은 시작일 값이라 LeaveRuntime 에 넣지 않았다 | src/server/hr/leave/saveSettings.ts:32-33 | 없음(뜻이 다름) |
