# REPORT_PGR164-LVHOL

## §1 실패 확인
구현 전 `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_holiday_lock.test.ts` 실행 결과(exit 1):
```
Error: Cannot find module '../../src/server/hr/leave/holidays' imported from A:/lanes/pgr164-lvhol/tests/pg/pg_leave_holiday_lock.test.ts
```

## 바꾼 파일별 줄 수 변화
- `src/app/api/v2/hr/me/leave-requests/route.ts`: +8 / -1 (`+9/-1` diff 기준 +7)
- `src/app/api/v2/r/[resource]/[id]/transition/route.ts`: +1
- `src/lib/holidays/koreanHolidays.ts`: +12
- `src/server/hr/leave/accrual.ts`: +6 / -2 (`+8/-2` diff 기준 +6)
- `src/server/hr/leave/balance.ts`: +5 / -2 (`+7/-2` diff 기준 +5)
- `src/server/hr/leave/requestRules.ts`: +4 / -1 (`+5/-1` diff 기준 +4)
- `src/server/http/defineRoute.ts`: +2 / -1 (`+3/-1` diff 기준 +2)
- `src/server/resources/domains/hr_approval_hr2.ts`: +2
- `src/server/resources/types.ts`: +2 / -1 (`+3/-1` diff 기준 +2)
- `src/server/hr/leave/holidays.ts`: 신규 생성
- `tests/pg/pg_leave_holiday_lock.test.ts`: 신규 생성

## `wc -l` 결과
- `src/server/http/defineRoute.ts`: 198
- `src/server/hr/leave/balance.ts`: 188
- `src/server/resources/domains/hr_approval_hr2.ts`: 192

## verify 결과 (exit 0)
1. `npx vitest run -c vitest.pg.config.mts ...`: 10 files passed, 61 tests passed
2. `npx vitest run src/lib/holidays/koreanHolidays.test.ts src/lib/hr/leaveAttendanceGrants.test.ts`: 2 files passed, 20 tests passed
3. `npx tsc --noEmit -p tsconfig.json`: exit 0
4. `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 0, 기준선 0)
5. `node scripts/harness/error-leak-guard.mjs`: PASS (94, 기준선 94)
6. `npm run lint`: PASS (errors=0, warnings=217, max=220)
