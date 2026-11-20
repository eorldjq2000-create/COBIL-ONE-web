# PGR155-LVE 보고서

## 1. §1 실패하는 시험 먼저 실행 결과
- 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_balance.test.ts`
- 결과: `Test Files  1 failed (1)` (구현 파일 미존재로 import 실패)

## 2. verify 실행 결과 (exit code 0)
- `npx vitest run src/server/hr/leave/grants.test.ts src/server/modules/routeModuleMap.test.ts`: `Test Files  2 passed (2)`, `Tests  9 passed (9)`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_balance.test.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts`: `Test Files  3 passed (3)`, `Tests  25 passed (25)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/error-leak-guard.mjs`: `[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.`
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## 3. owns 파일 줄 수 (`wc -l`)
- `src/server/hr/leave/balance.ts`: 170줄
- `src/app/api/v2/hr/me/leave-balance/route.ts`: 25줄
- `src/app/api/v2/hr/leave-balance/route.ts`: 20줄
- `tests/pg/pg_leave_balance.test.ts`: 157줄

## 4. 남은 막음
없음
