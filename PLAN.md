---
intent: "PGR180-BKSCOPE2: PGR180-BKSCOPE1 보정 — pg_dump --extension=<이름> 은 원본에 그 확장이 없으면 exit 1('no matching extensions were found')이라 pgcrypto 없는 원본(tests/pg/backup_restore_safety.test.ts 의 원본 DB) 백업이 실패했다. runPgDump 가 원본에 실제로 있는 BACKUP_EXTENSIONS 만 --extension 으로 넘기게 하고, 1차 작업 트리 변경과 함께 커밋한다"
risk: high
owns:
  - src/server/backup/databaseSafety.ts
  - src/server/backup/pgCommand.ts
  - tests/pg/pgr180_backup_scope.test.ts
  - .github/workflows/scheduled-jobs.yml
  - docs/operations/backup.md
  - REPORT_PGR180-BKSCOPE2.md
owns_source: "클로드 확인(레인 lane/pgr170-cadm, 기준 2853c263, 11-22). 작업 트리에 PGR180-BKSCOPE1 1차 결과가 미커밋으로 있다: databaseSafety.ts(+16/-3)·pgCommand.ts(+3/-2)·scheduled-jobs.yml(+1/-1)·backup.md(+12/-3)·새 시험 tests/pg/pgr180_backup_scope.test.ts(111줄). 클로드가 diff 를 읽어 1차 계약 원문과 같음을 확인했다(시험 파일은 글자 단위로 같음). 1차 verify 결과: src/server/backup 단위 25개 통과, pgr180_backup_scope·backup_restore·w4_z_backup 통과, backup_restore_safety 만 beforeAll(:48) 'Backup failed' 로 실패. WSL PG 18 재현: pgcrypto 없는 DB 에서 'pg_dump --schema=app --schema=public --extension=pgcrypto' exit 1, '--extension' 없이 exit 0. pgcrypto 가 public 에 있는 DB 에서 '--schema=app --schema=public' 만 주면 확장이 덤프에 들어가지 않는다(pg_restore -l 에 EXTENSION 없음) — 그래서 --extension 은 있어야 한다. pgCommand.ts 는 이미 withDbClient(./auditLog)를 가져온다(:5). runPgDump 호출부는 src/server/backup/backupService.ts:36 과 새 시험 (e) 두 곳이고, 둘 다 databaseUrl 을 넘긴다."
tests_checked:
  - "tests/pg/backup_restore_safety.test.ts — 바꾸지 않고 통과해야 한다(원본에 pgcrypto 없음, 이 보정이 겨냥하는 시험)"
  - "tests/pg/pgr180_backup_scope.test.ts — 1차 (a)~(f) 는 바꾸지 않는다. (e) 는 원본에 pgcrypto 가 있어 계속 확장을 복원해야 통과한다. 아래 §1 의 (g) 하나만 더한다"
  - "tests/pg/backup_restore.test.ts·tests/pg/w4_z_backup.test.ts·src/server/backup/*.unit.test.ts — 바꾸지 않는다"
verify: npx vitest run src/server/backup && npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts tests/pg/backup_restore_safety.test.ts tests/pg/backup_restore.test.ts tests/pg/w4_z_backup.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - "1차 계약이 pg_dump --extension 은 없는 확장이면 무시된다고 가정했다 — 실제로는 exit 1 이라 pgcrypto 없는 원본 백업이 실패했다(클로드 계약 오류, 안티는 계약대로 멈춤)"
open:
  - none
---

# PGR180-BKSCOPE2 — 원본에 있는 확장만 덤프 인자로

작업 트리의 1차 변경(위 owns_source)을 되돌리지 않는다. 그 위에 아래 두 곳만 더한다.

## 할 일

### §0 실패하는 시험 먼저
§1 의 (g) 를 먼저 넣고 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts` 를 한 번 돌려 (g) 가 실패하는 것을 확인해 REPORT 에 적는다.

### §1 tests/pg/pgr180_backup_scope.test.ts 에 (g) 추가
`it('(f) backup and restore drill succeed and compare exactly the backup-scope tables', ...)` 블록이 끝나는 `  });` 줄과 파일 마지막 `});` 줄 사이에 빈 줄 하나와 아래 블록을 넣는다(원문 그대로).

```ts
  it('(g) runPgDump skips backup extensions the source does not have', async () => {
    const plainDb = `cobil_test_scope_plain_${suffix}`;
    const plainUrl = `postgres://postgres@127.0.0.1:5432/${plainDb}`;
    await query('postgres', `CREATE DATABASE ${plainDb} TEMPLATE template0`);
    try {
      await query(plainDb, 'CREATE SCHEMA app; CREATE TABLE app.t (id int); INSERT INTO app.t VALUES (1)');
      const size = await withDbClient(plainUrl, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        try {
          const snapshot = (await client.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot as string;
          return await runPgDump({ databaseUrl: plainUrl, snapshot,
            consume: async (stream) => Buffer.concat(await stream.toArray()).length });
        } finally { await client.query('COMMIT'); }
      });
      expect(size).toBeGreaterThan(0);
    } finally { await query('postgres', `DROP DATABASE IF EXISTS ${plainDb} WITH (FORCE)`); }
  });
```

### §2 src/server/backup/pgCommand.ts 의 runPgDump
1. `if (!/^[a-f\d-]+$/i.test(options.snapshot)) throw new Error('Invalid dump snapshot');` 줄 바로 뒤에 아래 블록을 넣는다.

```ts
  // pg_dump --extension 은 원본에 없는 이름이면 실패한다. 원본에 있는 백업 대상 확장만 넘긴다.
  const extensions = await withDbClient(options.databaseUrl, async (client) => (await client.query(
    'SELECT extname FROM pg_extension WHERE extname = ANY($1::text[]) ORDER BY extname',
    [[...BACKUP_EXTENSIONS]])).rows.map((row) => row.extname as string));
```

2. 인자 줄의 `...BACKUP_EXTENSIONS.map((extension) => \`--extension=${extension}\`)` 를 `...extensions.map((extension) => \`--extension=${extension}\`)` 로 바꾼다. 그 밖의 인자는 그대로.
3. import 줄(:6)의 BACKUP_EXTENSIONS 는 §2-1 에서 계속 쓰므로 그대로 둔다.

### §3 REPORT_PGR180-BKSCOPE2.md
레인 루트에 만든다. 담을 것: §0 의 (g) 실패 확인, verify 각 명령 결과(통과 시험 수), 1차+2차 바꾼 파일과 줄 수, 커밋 해시.

### §4 커밋
verify 가 exit 0 일 때만 아래 한 줄로 커밋한다. 1차 변경 파일과 새 시험 파일, REPORT_PGR180-BKSCOPE2.md 를 함께 넣는다. PLAN.md 와 REPORT_PGR180-BKSCOPE1.md 는 커밋에 넣지 않는다.
git commit -m "fix(backup): PGR180-BKSCOPE2 백업 범위를 app·public+pgcrypto 로 고정해 복구 가능하게(원본에 있는 확장만), 샌드박스 빈 public 제거, 매시 백업은 cobil_backup 주소 사용"

## 금지
- 1차 변경을 되돌리거나 다르게 다시 쓰지 않는다. databaseSafety.ts·scheduled-jobs.yml·backup.md 는 이번에 고치지 않는다(owns 에 있는 것은 1차 미커밋 변경을 커밋에 넣기 위해서다).
- tests/pg/backup_restore_safety.test.ts·tests/pg/backup_restore.test.ts·tests/pg/w4_z_backup.test.ts·src/server/backup/*.unit.test.ts 를 고치지 않는다. pgr180_backup_scope.test.ts 의 (a)~(f) 를 고치지 않는다. 시험이 실패하면 단언을 바꾸지 말고 실패 줄을 REPORT 에 적고 멈춘다.
- BACKUP_EXTENSIONS 에서 pgcrypto 를 빼거나, `--extension` 인자를 통째로 없애지 않는다(운영 덤프에서 pgcrypto 가 빠져 app.uuidv7() 가 깨진다).
- pg_dump 에 `--exclude-schema`·`-t`·`--strict-names` 를 쓰지 않는다. runPgRestore 인자(src/server/backup/pgCommand.ts:67 근처 `['--dbname', ...]` 줄)를 바꾸지 않는다. 호출부 src/server/backup/backupService.ts:36 은 고치지 않는다.
- 운영 DB·.env·A:/lanes/_secrets 에 접속하거나 읽지 않는다. --no-verify·--force 를 쓰지 않는다.
