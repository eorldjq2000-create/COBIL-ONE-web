# REPORT_PGR180-BKSCOPE1

## §0 실패하는 시험 먼저 (구현 전)
`npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts` 실행 결과 6개 중 5개 실패:
- `(a) backup scope is app and public with pgcrypto`
- `(b) tableRowCounts counts only backup-scope tables`
- `(d) createSandbox removes the empty public schema`
- `(e) dump restores app, public and pgcrypto but not other schemas`
- `(f) backup and restore drill succeed and compare exactly the backup-scope tables`

## verify 실행 결과
1. `npx vitest run src/server/backup` — **PASS** (4 files, 25 tests passed)
2. `npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts tests/pg/backup_restore_safety.test.ts tests/pg/backup_restore.test.ts tests/pg/w4_z_backup.test.ts` — **FAIL** (exit code 1)
   - `tests/pg/pgr180_backup_scope.test.ts`: PASS (6 passed)
   - `tests/pg/backup_restore.test.ts`: PASS
   - `tests/pg/w4_z_backup.test.ts`: PASS
   - `tests/pg/backup_restore_safety.test.ts`: **FAIL** (`beforeAll` at `tests/pg/backup_restore_safety.test.ts:48` — `Error: Backup failed; no successful backup was published`, 12 tests skipped)
     - 원인: `backup_restore_safety.test.ts`의 `sourceDb`에는 `pgcrypto` 확장이 설치되어 있지 않아 `pg_dump --extension=pgcrypto`가 실패함.
   - `PLAN.md` 금지 규칙("시험이 실패하면 단언을 바꾸지 말고 실패 줄을 REPORT 에 적고 멈춘다")에 따라 이후 단계(`tsc`, `line-guard`, `test-collection-guard`, `lint`, 커밋)는 중단함.

## 바꾼 파일
- `tests/pg/pgr180_backup_scope.test.ts` (신규, 111줄)
- `src/server/backup/databaseSafety.ts` (+16/-3줄)
- `src/server/backup/pgCommand.ts` (+3/-2줄)
- `.github/workflows/scheduled-jobs.yml` (+1/-1줄)
- `docs/operations/backup.md` (+12/-3줄)
- `REPORT_PGR180-BKSCOPE1.md` (신규)

## 커밋 해시
- 미커밋 (`verify` exit 1로 인해 `PLAN.md` §7에 따라 커밋하지 않음)
