# REPORT_PGR157-LINT

## 1. 변경 내역 (파일:줄 전·후)

- `tests/pg/fixtures/pg_leave_accrual_fixture.ts:15`
  - 전: `export interface RequestAs { companyId?: string; userId?: string; branchId?: string | null }`
  - 후: `export interface RequestAs { companyId?: string; user_id?: string; branchId?: string | null }`
- `tests/pg/fixtures/pg_leave_accrual_fixture.ts:18`
  - 전: `return withRequest({ user_id: o.userId ?? env.seed.userAId, companyId: o.companyId ?? env.seed.companyAId, branchId: o.branchId ?? null }, fn);`
  - 후: `return withRequest({ user_id: o.user_id ?? env.seed.userAId, companyId: o.companyId ?? env.seed.companyAId, branchId: o.branchId ?? null }, fn);`
- `tests/pg/pg_leave_read.test.ts:15`
  - 전: `const asB = () => ({ companyId: env.seed.companyBId, userId: env.seed.userBId });`
  - 후: `const asB = () => ({ companyId: env.seed.companyBId, user_id: env.seed.userBId });`
- `tests/pg/pg_leave_accrual_schema.test.ts:124`
  - 전: `const seen = async (userId: string, companyId: string, branchId: string | null) => (await withRequest({ user_id: userId, companyId, branchId },`
  - 후: `const seen = async (user_id: string, companyId: string, branchId: string | null) => (await withRequest({ user_id, companyId, branchId },`

## 2. ESLint 개별 검사

```
ESLINT_USE_FLAT_CONFIG=true npx eslint -f unix tests/pg/fixtures/pg_leave_accrual_fixture.ts tests/pg/pg_leave_read.test.ts tests/pg/pg_leave_accrual_schema.test.ts
```
- 결과: 경고 0건 (exit code 0)

## 3. verify 실행 결과 (끝 15줄 및 exit code)

```
 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  23:57:36
   Duration  16.08s (transform 1.99s, setup 0ms, import 8.44s, tests 5.83s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
- exit code: `0`
