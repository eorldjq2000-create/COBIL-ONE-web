# REPORT_PGR154-LVD

## 1. §1 실패하는 시험 먼저 (구현 전 실행)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_cron.test.ts` → `Test Files 1 failed (1)` (import `../../src/app/api/v2/cron/leave-accrual/route` 미존재로 1 suite 실패, exit code 1)

## 2. verify 실행 결과 (exit code 0)
- `npx vitest run src/server/cron/v2CronSchedule.test.ts src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts` → `Test Files  3 passed (3) / Tests  17 passed (17)` (참고: `v2CronSchedule.test.ts:7` 시험 제목의 6개는 옛 수)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_cron.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts` → `Test Files  3 passed (3) / Tests  28 passed (28)`
- `npx tsc --noEmit -p tsconfig.json` → exit 0
- `node scripts/harness/line-guard.mjs` → `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/error-leak-guard.mjs` → `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
- `npm run lint` → `[lint-flat] errors=0 warnings=217 max=220`

## 3. owns 파일 줄 수 (`wc -l`, 전부 200 이하)
- `src/server/hr/leave/accrual.ts`: 106
- `src/app/api/v2/cron/leave-accrual/route.ts`: 24
- `src/server/cron/v2CronSchedule.ts`: 58
- `src/server/cron/v2CronSchedule.test.ts`: 117
- `tests/pg/pg_leave_accrual_cron.test.ts`: 157

## 4. 남은 막음

| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/server/hr/leave/accrual.ts (writeCompanyAccruals 의 ATTENDANCE_RULE_OFF 분기) | 시행일이 9999-12-31 인 동안 회사마다 SKIPPED_ATTENDANCE_OFF, 발생 0 | leave-80 ③④(출근율 입력·스냅샷) 병합 뒤 leaveAttendanceRate.ts:7 상수를 실제 날짜로 바꾸는 계약 |
