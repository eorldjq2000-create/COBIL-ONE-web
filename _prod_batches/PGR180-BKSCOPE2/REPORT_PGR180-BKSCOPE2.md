# REPORT_PGR180-BKSCOPE2

## 1. §0 실패 확인 (수정 전)
- 실행: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts`
- 결과: exit 1 (`1 failed | 6 passed (7)`)
- 실패 항목: `(g) runPgDump skips backup extensions the source does not have` — `Error: pg_dump exited with code 1` (`src/server/backup/pgCommand.ts:32`)

## 2. §2 수정 내용
- `src/server/backup/pgCommand.ts` (`runPgDump`): `pg_extension` 조회로 원본 DB에 실제로 존재하는 `BACKUP_EXTENSIONS`만 `--extension=<extname>` 인자로 전달하도록 보정.

## 3. verify 결과 (exit 0)
- `npx vitest run src/server/backup`: 4 files passed, 25 tests passed
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts tests/pg/backup_restore_safety.test.ts tests/pg/backup_restore.test.ts tests/pg/w4_z_backup.test.ts`: 4 files passed, 27 tests passed
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 0건)
- `node scripts/harness/test-collection-guard.mjs`: PASS (미수집 4건, 기준선 4건)
- `npm run lint`: errors=0, warnings=217 (max=220)

## 4. 1차 + 2차 바꾼 파일 및 줄 수
- `.github/workflows/scheduled-jobs.yml`: +1 / -1
- `docs/operations/backup.md`: +12 / -3
- `src/server/backup/databaseSafety.ts`: +16 / -3
- `src/server/backup/pgCommand.ts`: +7 / -2
- `tests/pg/pgr180_backup_scope.test.ts`: 신규 129줄 (1차 111줄 + 2차 `(g)` 18줄)
- `REPORT_PGR180-BKSCOPE2.md`: 신규
