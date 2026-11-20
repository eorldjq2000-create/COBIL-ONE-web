# PGR153-LVC 작업 보고

## 1. §1 실패하는 시험 먼저 실행 결과 (§2 모듈 작성 전)

- `npx vitest run src/server/hr/leave/grants.test.ts` → `Test Files  1 failed (1)` (모듈 `./grants` 미존재로 import 실패)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_read.test.ts` → `Test Files  1 failed (1)` (모듈 `../../src/server/hr/leave/employees` 미존재로 import 실패)

## 2. verify 명령 실행 결과 (exit code: 0)

- `npx vitest run src/server/hr/leave/grants.test.ts src/lib/hr/leaveEntitlement.test.ts src/lib/hr/leaveAttendanceGrants.test.ts`: `Test Files  3 passed (3)`, `Tests  44 passed (44)`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_read.test.ts`: `Test Files  1 passed (1)`, `Tests  8 passed (8)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0 (에러 없음)
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `npm run lint`: `[lint-flat] errors=0 warnings=220 max=220`

## 3. 여섯 파일 줄 수 (`wc -l`, 전부 200 이하)

| 파일 | 줄 수 |
| --- | ---: |
| `src/server/hr/leave/grants.ts` | 31 |
| `src/server/hr/leave/grants.test.ts` | 62 |
| `src/server/hr/leave/settings.ts` | 92 |
| `src/server/hr/leave/employees.ts` | 73 |
| `tests/pg/fixtures/pg_leave_accrual_fixture.ts` | 88 |
| `tests/pg/pg_leave_read.test.ts` | 110 |

## 4. 남은 막음

없음.
