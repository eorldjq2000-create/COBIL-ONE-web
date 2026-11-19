# REPORT — PGR110-PERMGUARD

## 1. §1 실패하는 시험 먼저 (0070 적용 전)

`npx vitest run -c vitest.pg.config.mts tests/pg/pgr110_manage_permission_guards.test.ts` (exit code 1):
- `G1 manage 만 가진 회원은 권한을 줄 수 없다`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G2 manage 만 가진 회원은 권한을 회수할 수 없다`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G3 대표 권한(* 행위·* 자원·admin 행위)은 줄 수 없다`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G4 자기 자신에게는 주거나 회수할 수 없다`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G5 대표 권한 행은 회수할 수 없다`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G6 행위 이름은 소문자만`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G7 다른 회사의 grant id 는 회수할 수 없다`: **PASS**
- `G8 회수할 때 행위·자원 이름이 행과 다르면 거부`: **FAIL** (manage_permission 이 거부되지 않고 UUID 반환)
- `G9 대표는 남에게 소문자 권한을 주고 회수할 수 있다(회귀)`: **PASS**

## 2. 바꾼 파일 (`owns` 범위 확인)

- `db/migrations/0070_manage_permission_guards.sql` (신규)
- `tests/pg/pgr110_manage_permission_guards.test.ts` (신규)
- `REPORT_PGR110-PERMGUARD.md` (신규)

모두 `PLAN.md` `owns` 목록에 포함됨.

## 3. `verify` 실행 결과

실행 명령:
`npx vitest run -c vitest.pg.config.mts tests/pg/pgr110_manage_permission_guards.test.ts tests/pg/pgr104_manage_permission_revoke.test.ts tests/pg/pgr105_member_permissions.test.ts tests/pg/pgr106_member_access.test.ts tests/pg/db.test.ts && npx tsc --noEmit -p . && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint`

- 종료 코드: **0**
- Vitest PG 시험: **5개 파일 통과, 37개 시험 통과, 0개 실패**
- `tsc --noEmit -p .`: **통과**
- `line-guard.mjs`: **PASS** (200줄 초과 0개)
- `test-collection-guard.mjs`: **PASS** (미수집 4개, 기준선 4개)
- `npm run lint`: **errors=0**, warnings=217 (max=220)

## 4. 운영 반영 안내

운영 DB 에는 0068·0069 와 함께 사장님 승인 뒤 적용
