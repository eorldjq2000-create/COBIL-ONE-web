# REPORT_PGR170-CADM1

## 1. §0 실패하는 시험 먼저 확인
- `npx vitest run src/server/db/adminPool.test.ts`: 4 failed | 6 passed (10)
  - `(k) production + cobil_app 계정 주소 -> 관리자 전용 계정이 아니라서 시작하지 않는다`
  - `(l) production + Supabase 풀러의 postgres 계정 주소 -> 시작하지 않는다`
  - `(n) production + 주소 형식이 아닌 값 -> 시작하지 않는다`
  - `(o) production + cobil_admin 계정 주소 -> 로그인할 수 없는 권한 묶음 역할이라 시작하지 않는다`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr170_operator_backup_roles.test.ts`: 1 failed | 23 passed (24)
  - `(k) 0077 을 다시 실행해도 오류가 없고 소속은 그대로다` (ENOENT: `db/migrations/0077_operator_backup_roles.sql` 없음)

## 2. verify 실행 결과 (exit code 0)
- `npx vitest run src/server/db/adminPool.test.ts`: 1 passed, 10 passed (10)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr170_operator_backup_roles.test.ts tests/pg/w4_cadm_role_split.test.ts`: 2 passed, 38 passed (38)
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 0, 기준선 0)
- `node scripts/harness/test-collection-guard.mjs`: PASS (미수집 4개, 기준선 4개)
- `npm run lint`: errors=0, warnings=217, max=220

## 3. 변경 파일 목록 (`owns` 범위)
- `db/migrations/0077_operator_backup_roles.sql` (23줄)
- `tests/pg/pgr170_operator_backup_roles.test.ts` (219줄)
- `src/server/db/adminPool.ts` (71줄)
- `src/server/db/adminPool.test.ts` (140줄)
- `REPORT_PGR170-CADM1.md`
