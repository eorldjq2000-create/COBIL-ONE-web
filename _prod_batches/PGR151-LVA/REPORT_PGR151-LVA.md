# PGR151-LVA 보고서

## 1. §1 시험을 0073 없이 돌렸을 때의 실패 수
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_schema.test.ts` → `Tests  10 failed (10)` (exit 1)

## 2. verify 명령별 마지막 요약 줄
- `npx vitest run -c vitest.pg.config.mts tests/pg/pg_leave_accrual_schema.test.ts tests/pg/pgr5_attendance_flow.test.ts tests/pg/pgr5_attendance_isolation.test.ts tests/pg/w4_h_attendance_leave.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_7_hr_flow.test.ts tests/pg/sec_hardening.test.ts tests/pg/fk_index.test.ts tests/pg/migrate.test.ts` → `Test Files  9 passed (9) / Tests  54 passed (54)` (exit 0)
- `npx tsc --noEmit -p tsconfig.json` → exit 0 (에러 없음)
- `node scripts/harness/line-guard.mjs` → `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)
- `npm run lint` → `[lint-flat] errors=0 warnings=219 max=220` (exit 0)

## 3. 파일 줄 수
- `db/migrations/0073_leave_accrual.sql`: 130줄
- `tests/pg/pg_leave_accrual_schema.test.ts`: 165줄

## 4. 남은 막음
없음

## 5. 운영 적용 전 확인
운영 PG 에 `select count(*) from app.leave_ledger where event_type = 'ADJUST'` 가 0 이어야 0073 의 CHECK 추가가 성공한다(이 계약은 운영 DB 를 조회하지 않는다).
