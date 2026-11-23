# PGR169-LVSRV1 보고서

## 1. §1 실패하는 시험 결과
구현 전(`task-22`) `src/server/hr/leave/snapshot.test.ts` 에서 3건 실패:
- `PGR169 마감 전에는 확정하지 않는다(완성점검 M3) > 판정 기간 달은 시작 달부터 부여일 전날 달까지` (`TypeError: judgementMonths is not a function`)
- `PGR169 마감 전에는 확정하지 않는다(완성점검 M3) > 마감 월이 없는 회사는 그대로, 판정 기간 달이 다 마감됐으면 그대로, 하나라도 비면 PROVISIONAL` (`TypeError: holdUntilClosed is not a function`)
- `PGR169 마감 전에는 확정하지 않는다(완성점검 M3) > 판정 밖 부여·이미 PROVISIONAL·판정 기간 없음은 건드리지 않는다` (`TypeError: holdUntilClosed is not a function`)

## 2. verify 실행 결과 (`task-42`, exit 0)
- `npx vitest run src/server/hr/leave/snapshot.test.ts src/server/hr/leave/grants.test.ts`: 2 files passed, 14 tests passed
- `npx vitest run -c vitest.pg.config.mts ...` (12개 파일): 12 files passed, 76 tests passed
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: 200줄 초과 파일 0개 (기준선 0), PASS
- `node scripts/harness/error-leak-guard.mjs`: 94건 (기준선 94), PASS
- `npm run lint`: errors=0, warnings=217 (max=220), PASS

## 3. 바뀐 파일 `wc -l` (모두 200줄 미만)
- `db/migrations/0076_leave_accrual_route_scope.sql`: 20
- `src/server/hr/leave/accrual.ts`: 168
- `src/server/hr/leave/snapshot.ts`: 74
- `src/server/hr/leave/snapshot.test.ts`: 94
- `src/server/hr/leave/settings.ts`: 118
- `src/server/hr/leave/saveSettings.ts`: 64
- `tests/pg/pg_leave_accrual_closing.test.ts`: 47
- `tests/pg/pg_leave_settings_repair.test.ts`: 51
- `tests/pg/pg_leave_accrual_schema.test.ts`: 168
- `tests/pg/pg_leave_read.test.ts`: 116

## 4. 남은 막음
| 남은 막음 | 파일:줄 | 기다리는 것 |
|---|---|---|
| 설정 화면이 GET 503 이면 PUT 폼을 못 연다 | 연차 설정 화면(H 화면 세션 몫) | 화면이 503 LEAVE_SETTINGS_INVALID 때 복구 폼(방식·근태 기준)을 보여 준다 |
| select using (true) 선례 두 곳 | db/migrations/0048_payment_portone.sql:19, db/migrations/0054_autopay.sql:73-74 | 같은 방식으로 좁히는 별도 계약 |
