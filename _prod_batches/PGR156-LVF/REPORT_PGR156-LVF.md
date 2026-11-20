# REPORT_PGR156-LVF

## 1. §1 실패하는 시험 먼저 (§2 전 실행 결과)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_settings_adjust.test.ts` → `Test Files  1 failed (1)` (`Cannot find module '../../src/app/api/v2/hr/leave-accrual/settings/route'`)

## 2. verify 실행 결과 (모두 exit 0)
- `npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts` → `Test Files  2 passed (2) / Tests  9 passed (9)`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_settings_adjust.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts` → `Test Files  3 passed (3) / Tests  24 passed (24)`
- `npx tsc --noEmit -p tsconfig.json` → exit 0 (0 errors)
- `node scripts/harness/line-guard.mjs` → `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (초과 0, 기준선 0)
- `node scripts/harness/error-leak-guard.mjs` → `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.` (94, 기준선 94)
- `npm run lint` → `[lint-flat] errors=0 warnings=217 max=220`

## 3. owns 파일 줄 수 (`wc -l`, 전부 200줄 이하)
- `src/server/hr/leave/saveSettings.ts`: 62
- `src/server/hr/leave/adjust.ts`: 47
- `src/app/api/v2/hr/leave-accrual/settings/route.ts`: 14
- `src/app/api/v2/hr/leave-adjustments/route.ts`: 8
- `tests/pg/pg_leave_settings_adjust.test.ts`: 146

## 4. 남은 막음
| 파일:줄 | 막음 | 기다리는 기능 |
|---|---|---|
| src/server/hr/leave/saveSettings.ts:34 (`effectiveFrom === '9999-12-31'`) | mode ≠ OFF 저장을 409 ATTENDANCE_RULE_REQUIRED 로 막음(OFF·basis 저장은 됨) | leave-80 ③④ 출근율 판정 규칙과 src/lib/hr/leaveAttendanceRate.ts:7 실제 시행일 |
