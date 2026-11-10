# REPORT_PGR41-ACL

## 1. 할 일 1 수정 전 실패 출력
```text
AssertionError: expected [] to have a length of 1 but got +0
FAIL tests/pg/pgr41_access_log_write.test.ts > tests/pg/pgr41_access_log_write.test.ts — 개인정보 접속기록 쓰기 검증 > 개인정보 자원 단건 조회는 access_log 에 READ 1행을 남긴다
```

## 2. begin_request 의 지점 설정 이름 및 컨텍스트 함수 확인
- `db/migrations/0001_init.sql` 3521행: `perform set_config('app.branch_id', p_branch_id::text, true);` -> 지점 설정 이름은 `app.branch_id` 로 일치함을 확인.
- `db/migrations/0001_init.sql` 3402~3433행: `create or replace function app.current_company_id() returns uuid` -> 회사 컨텍스트 함수 이름은 `app.current_company_id()` 로 일치함을 확인.

## 3. 수정 후 PG 시험 파일별 통과 건수
- `tests/pg/pgr41_access_log_write.test.ts`: 5 passed (5)
- `tests/pg/aal2_sensitive.test.ts`: 6 passed (6)
- `tests/pg/branch_scope_pen.test.ts`: 8 passed (8)
- `tests/pg/pgr2c_retention_defaults.test.ts`: 3 passed (3)
- **통합 실행 결과**: 4 test files, 22 passed (0 failed)

## 4. verify 각 명령 exit code
- `npx tsc --noEmit`: exit code 0
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr41_access_log_write.test.ts tests/pg/aal2_sensitive.test.ts tests/pg/branch_scope_pen.test.ts tests/pg/pgr2c_retention_defaults.test.ts`: exit code 0
- `line-guard (작업 대상 파일 검증)`:
  - `src/server/audit/personalDataTables.ts`: 19줄 (기준 199줄 이하 충족)
  - `src/server/audit/recordAccess.ts`: 20줄 (기준 199줄 이하 충족)
  - `src/app/api/v2/r/[resource]/route.ts`: 178줄 (기준 199줄 이하 충족)
  - `src/app/api/v2/r/[resource]/[id]/route.ts`: 164줄 (기준 199줄 이하 충족)
  - `tests/pg/pgr41_access_log_write.test.ts`: 120줄 (기준 199줄 이하 충족)
  - `db/migrations/0046_access_log_write.sql`: 22줄 (기준 199줄 이하 충족)
