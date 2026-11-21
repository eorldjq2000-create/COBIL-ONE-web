---
intent: "PGR180-BKSCOPE1: 실운영 전 조건 — 매시 암호화 백업이 실제로 복구되게 한다. 2026-11-21 운영 데이터 복구 연습에서 전체 덤프 복원이 'extension supabase_vault is not available' 로 실패했다. 덤프·행 수 비교 범위를 우리 스키마(app·public)+pgcrypto 로 한 곳에서 정하고, 복구 샌드박스는 빈 public 을 지운 뒤 복원하며, GitHub Actions 백업 작업은 읽기 전용 계정 cobil_backup 주소(비밀 BACKUP_DATABASE_URL)를 쓴다"
risk: high
owns:
  - src/server/backup/databaseSafety.ts
  - src/server/backup/pgCommand.ts
  - tests/pg/pgr180_backup_scope.test.ts
  - .github/workflows/scheduled-jobs.yml
  - docs/operations/backup.md
  - REPORT_PGR180-BKSCOPE1.md
owns_source: "클로드 확인(레인 lane/pgr170-cadm, 11-21). 운영 스키마는 app·auth·extensions·graphql·graphql_public·public·realtime·storage·vault, 확장은 pg_stat_statements@extensions·pgcrypto@public·supabase_vault@vault·uuid-ossp@extensions. app 에서 다른 스키마로 가는 외래키 0개. auth.users·storage.objects·vault.secrets 0행. WSL PG 18 에서 운영 덤프를 파이프로 바로 복원해 본 결과: 전체 덤프 → supabase_vault 없음 실패. Supabase 스키마를 빼는 방식 → extensions 스키마의 이벤트 트리거(issue_graphql_placeholder) 때문에 실패. '-n app -n public --extension=pgcrypto' → 'schema public already exists' 실패. 같은 범위를 template0 로 만든 빈 DB 에서 'DROP SCHEMA public' 뒤 복원 → 성공(app 301표·public 1표·pgcrypto, schema_migrations 72행, app.uuidv7() 동작). '-n app' 만으로는 복원은 되지만 pgcrypto 가 빠져 app.uuidv7()(db/migrations/0001_init.sql:39 public.gen_random_bytes)가 깨진다. -t 를 섞으면 -n 이 무시돼 쓰지 않는다. 범위 함수 호출부: tableRowCounts 는 src/server/backup/backupService.ts:33(원본 스냅샷)·src/server/backup/restoreService.ts:56(샌드박스) 두 곳, assertEmptyDatabase 는 src/server/backup/databaseSafety.ts:52(createSandbox 의 관리용 DB 검사)·src/server/backup/pgCommand.ts:64(runPgRestore 의 샌드박스 검사) 두 곳, createSandbox 는 src/server/backup/restoreService.ts:31 한 곳, runPgDump 는 src/server/backup/backupService.ts:36 한 곳. backup_run 기록(src/server/backup/auditLog.ts:31 insertBackupRunStart)은 BACKUP_RECORD_COMPANY_ID 가 있을 때만 실행되고 src/server/backup/backupService.ts:21 은 try 밖이다."
tests_checked:
  - "tests/pg/backup_restore_safety.test.ts — 바꾸지 않고 통과해야 한다. :75-81 '대상에 public.keep_me 가 있으면 거부'는 assertEmptyDatabase 가 모든 스키마를 계속 보아야 통과한다. :106-118 은 app 표만 쓰므로 범위를 좁혀도 그대로다"
  - "tests/pg/backup_restore.test.ts·tests/pg/w4_z_backup.test.ts — migrate 로 만든 원본(app·public)을 쓴다. 바꾸지 않고 통과해야 한다"
  - "src/server/backup/*.unit.test.ts 4개(backup·cli·r2BackupStore·stream) — pg_dump 인자를 단언하지 않는다(grep \"'-Fc'\" 0건). 바꾸지 않는다"
verify: npx vitest run src/server/backup && npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts tests/pg/backup_restore_safety.test.ts tests/pg/backup_restore.test.ts tests/pg/w4_z_backup.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR180-BKSCOPE1 — 백업 범위를 복구 가능한 범위로

## 할 일

### §0 실패하는 시험 먼저
§1 의 새 시험 파일을 먼저 만든다. §2·§3 전에 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr180_backup_scope.test.ts` 를 한 번 돌려 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다. BACKUP_SCHEMAS 가 아직 없어 파일 전체가 실패하는 것이 정상이다.

### §1 새 파일 tests/pg/pgr180_backup_scope.test.ts
아래 원문 그대로 만든다(한 글자도 바꾸지 않는다).

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runPgDump, runPgRestore } from '../../src/server/backup/pgCommand';
import { runBackup } from '../../src/server/backup/backupService';
import { runRestoreDrill } from '../../src/server/backup/restoreService';
import { resolveStore } from '../../src/server/backup/storeHelper';
import { withDbClient } from '../../src/server/backup/auditLog';
import {
  BACKUP_EXTENSIONS, BACKUP_SCHEMAS, assertEmptyDatabase, createSandbox, databaseIdentity, dropSandbox, tableRowCounts,
} from '../../src/server/backup/databaseSafety';

describe('PGR180-BKSCOPE1 backup scope', () => {
  const suffix = crypto.randomBytes(6).toString('hex');
  const sourceDb = `cobil_test_scope_src_${suffix}`;
  const adminDb = `cobil_test_scope_adm_${suffix}`;
  const sourceUrl = `postgres://postgres@127.0.0.1:5432/${sourceDb}`;
  const adminUrl = `postgres://postgres@127.0.0.1:5432/${adminDb}`;
  const encryptionKey = crypto.randomBytes(32).toString('base64');
  let storageDir: string;
  const query = async (database: string, sql: string, values: unknown[] = []) => {
    const client = new Client({ host: '127.0.0.1', user: 'postgres', database });
    await client.connect();
    try { return await client.query(sql, values); } finally { await client.end(); }
  };
  const userSchemas = `SELECT DISTINCT n.nspname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p', 'f') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' ORDER BY 1`;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'cobil-scope-'));
    await query('postgres', `CREATE DATABASE ${sourceDb}`);
    await query('postgres', `CREATE DATABASE ${adminDb} TEMPLATE template0`);
    await query(sourceDb, `CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;
      CREATE SCHEMA app;
      CREATE TABLE app.ledger_probe (id int PRIMARY KEY, amount numeric);
      INSERT INTO app.ledger_probe VALUES (1, 10), (2, 20);
      CREATE FUNCTION app.random_hex() RETURNS text LANGUAGE sql AS 'SELECT encode(public.gen_random_bytes(4), ''hex'')';
      CREATE TABLE public.schema_migrations (name text PRIMARY KEY);
      INSERT INTO public.schema_migrations VALUES ('0001_init.sql'), ('0002_hardening.sql'), ('0003_more.sql');
      CREATE SCHEMA outside_scope;
      CREATE TABLE outside_scope.ignored (id int);
      INSERT INTO outside_scope.ignored VALUES (1);`);
  });
  afterAll(async () => {
    await query('postgres', `DROP DATABASE IF EXISTS ${sourceDb} WITH (FORCE)`);
    await query('postgres', `DROP DATABASE IF EXISTS ${adminDb} WITH (FORCE)`);
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it('(a) backup scope is app and public with pgcrypto', () => {
    expect([...BACKUP_SCHEMAS]).toEqual(['app', 'public']);
    expect([...BACKUP_EXTENSIONS]).toEqual(['pgcrypto']);
  });

  it('(b) tableRowCounts counts only backup-scope tables', async () => {
    expect(await withDbClient(sourceUrl, tableRowCounts))
      .toEqual({ 'app.ledger_probe': 2, 'public.schema_migrations': 3 });
  });

  it('(c) assertEmptyDatabase still rejects a table outside the backup scope', async () => {
    await query(adminDb, 'CREATE SCHEMA stray; CREATE TABLE stray.t (id int)');
    try {
      await expect(withDbClient(adminUrl, assertEmptyDatabase)).rejects.toThrow(/empty/);
    } finally { await query(adminDb, 'DROP SCHEMA stray CASCADE'); }
  });

  it('(d) createSandbox removes the empty public schema', async () => {
    const sandbox = await createSandbox(adminUrl, await withDbClient(sourceUrl, databaseIdentity));
    try {
      expect((await query(sandbox.name, "SELECT 1 FROM pg_namespace WHERE nspname = 'public'")).rowCount).toBe(0);
    } finally { await dropSandbox(sandbox); }
  });

  it('(e) dump restores app, public and pgcrypto but not other schemas', async () => {
    const sandbox = await createSandbox(adminUrl, await withDbClient(sourceUrl, databaseIdentity));
    try {
      const dump = await withDbClient(sourceUrl, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        try {
          const snapshot = (await client.query('SELECT pg_export_snapshot() AS snapshot')).rows[0].snapshot as string;
          return await runPgDump({ databaseUrl: sourceUrl, snapshot,
            consume: async (stream) => Buffer.concat(await stream.toArray()) });
        } finally { await client.query('COMMIT'); }
      });
      await runPgRestore(dump, { targetDatabaseUrl: sandbox.url });
      expect((await query(sandbox.name, userSchemas)).rows.map((row) => row.nspname)).toEqual(['app', 'public']);
      expect((await query(sandbox.name, "SELECT 1 FROM pg_namespace WHERE nspname = 'outside_scope'")).rowCount).toBe(0);
      expect((await query(sandbox.name, "SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto'")).rowCount).toBe(1);
      expect((await query(sandbox.name, 'SELECT app.random_hex() AS v')).rows[0].v).toMatch(/^[0-9a-f]{8}$/);
      expect((await query(sandbox.name, 'SELECT count(*)::int AS n FROM public.schema_migrations')).rows[0].n).toBe(3);
    } finally { await dropSandbox(sandbox); }
  });

  it('(f) backup and restore drill succeed and compare exactly the backup-scope tables', async () => {
    const backup = await runBackup({ databaseUrl: sourceUrl, storageDir, encryptionKey });
    const manifest = JSON.parse(Buffer.from(await resolveStore(storageDir).get(backup.manifestKey)).toString('utf8'));
    expect(manifest.tableRowCounts).toEqual({ 'app.ledger_probe': 2, 'public.schema_migrations': 3 });
    const result = await runRestoreDrill({ objectKey: backup.objectKey, storageDir, encryptionKey,
      sourceDatabaseUrl: sourceUrl, targetDatabaseUrl: adminUrl });
    expect(result.status, JSON.stringify(result.verificationReport)).toBe('SUCCESS');
    expect(result.verificationReport.verifiedTables).toEqual({
      'app.ledger_probe': { expected: 2, actual: 2, match: true },
      'public.schema_migrations': { expected: 3, actual: 3, match: true },
    });
    expect((await query('postgres', 'SELECT 1 FROM pg_database WHERE datname = $1',
      [result.targetEnvironment])).rowCount).toBe(0);
  });
});
```

### §2 src/server/backup/databaseSafety.ts 바꾸기
1. `export const quoteIdentifier = ...`(:8) 바로 뒤에 빈 줄 하나와 아래 선언을 넣는다.

```ts
// 백업·복구 연습 범위. Supabase 관리 스키마(auth·storage·realtime·vault·graphql·extensions)는
// 일반 Postgres 에 복원되지 않아(supabase_vault 확장·이벤트 트리거) 넣지 않는다. Auth 를 쓰기 시작하면 더한다.
export const BACKUP_SCHEMAS = ['app', 'public'] as const;
export const BACKUP_EXTENSIONS = ['pgcrypto'] as const;
```

2. `userTables`(:24-29)를 아래로 바꾼다. 인자가 없으면 지금처럼 모든 사용자 스키마를 본다.

```ts
export async function userTables(client: Client, schemas?: readonly string[]): Promise<Array<{ schema: string; table: string }>> {
  return (await client.query(`SELECT n.nspname AS schema, c.relname AS table
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND ($1::text[] IS NULL OR n.nspname = ANY($1::text[]))
      AND c.relkind IN ('r', 'p', 'f') ORDER BY n.nspname, c.relname`, [schemas ? [...schemas] : null])).rows;
}
```

3. `assertEmptyDatabase`(:31-33)는 바꾸지 않는다(인자 없이 모든 스키마를 계속 본다).
4. `tableRowCounts` 안의 `for (const { schema, table } of await userTables(client)) {`(:37)를 `for (const { schema, table } of await userTables(client, BACKUP_SCHEMAS)) {` 로 바꾼다. 그 밖의 줄은 그대로.
5. `createSandbox`(:49-59)에서 `url.pathname = \`/${name}\`;`(:56)와 `return { name, url: url.toString(), adminUrl };`(:57) 사이에 아래 블록을 넣는다.

```ts
    // 덤프가 CREATE SCHEMA public 을 담고 있어서, 갓 만든 샌드박스의 빈 public 을 먼저 지운다.
    try {
      await withDbClient(url.toString(), (sandbox) => sandbox.query('DROP SCHEMA public'));
    } catch (error) {
      await client.query(`DROP DATABASE ${quoteIdentifier(name)} WITH (FORCE)`);
      throw error;
    }
```

### §3 src/server/backup/pgCommand.ts 바꾸기
1. `import { assertEmptyDatabase, isSandboxName } from './databaseSafety';`(:6)를 `import { BACKUP_EXTENSIONS, BACKUP_SCHEMAS, assertEmptyDatabase, isSandboxName } from './databaseSafety';` 로 바꾼다.
2. runPgDump 의 인자 줄 `    ['-Fc', '--no-owner', '--no-privileges', \`--snapshot=${options.snapshot}\`], async (child) => {`(:53)를 아래 두 줄로 바꾼다.

```ts
    ['-Fc', '--no-owner', '--no-privileges', ...BACKUP_SCHEMAS.map((schema) => `--schema=${schema}`),
      ...BACKUP_EXTENSIONS.map((extension) => `--extension=${extension}`), `--snapshot=${options.snapshot}`], async (child) => {
```

runPgRestore 인자(:66)는 바꾸지 않는다.

### §4 .github/workflows/scheduled-jobs.yml 한 줄
postgres-backup 작업의 `          DATABASE_URL: ${{ secrets.DATABASE_URL }}`(:55)를 `          DATABASE_URL: ${{ secrets.BACKUP_DATABASE_URL }}` 로 바꾼다(들여쓰기 그대로). 다른 줄(:61 BACKUP_RECORD_COMPANY_ID 포함)은 바꾸지 않는다.

### §5 docs/operations/backup.md
1. `2. 사용자 스키마 전체 테이블의 정확한 행 수를 읽고 \`pg_export_snapshot()\`을 내보낸다.` 줄을 `2. 백업 범위(아래 "백업 범위와 실행 위치") 테이블의 정확한 행 수를 읽고 \`pg_export_snapshot()\`을 내보낸다.` 로 바꾼다.
2. `3. 같은 스냅샷을 \`pg_dump -Fc --snapshot=…\`에 전달한다.` 줄을 `3. 같은 스냅샷을 \`pg_dump -Fc --schema=app --schema=public --extension=pgcrypto --snapshot=…\`에 전달한다.` 로 바꾼다.
3. 표의 `| \`DATABASE_URL\` | 원본 Postgres 접속 |` 줄을 `| \`DATABASE_URL\` | 원본 Postgres 접속(GitHub Actions 는 비밀 \`BACKUP_DATABASE_URL\` 을 이 이름으로 넘긴다) |` 로 바꾼다.
4. `## 전용 비공개 버킷과 키` 줄 바로 위에 아래 절을 넣는다(절 끝에 빈 줄 하나).

```md
## 백업 범위와 실행 위치

- 덤프와 행 수 비교 범위는 `src/server/backup/databaseSafety.ts` 의 `BACKUP_SCHEMAS`(`app`·`public`)와 `BACKUP_EXTENSIONS`(`pgcrypto`) 한 곳에서 정한다. `app.uuidv7()` 가 `public.gen_random_bytes` 를 부르므로 pgcrypto 를 빼면 안 된다.
- Supabase 가 관리하는 스키마(`auth`·`storage`·`realtime`·`vault`·`graphql`·`graphql_public`·`extensions`)는 넣지 않는다. 전체 덤프는 `supabase_vault` 확장과 `extensions` 스키마의 이벤트 트리거 때문에 일반 Postgres 에 복원되지 않는다(2026-11-21 운영 덤프로 확인). 그날 `auth.users`·`storage.objects`·`vault.secrets` 는 0행이었다. Supabase Auth 를 쓰기 시작하면 `BACKUP_SCHEMAS` 에 더하고 복구 연습을 다시 한다. Storage 파일 본문은 DB 밖이라 이 백업에 없다.
- 복구 연습 샌드박스는 만든 직후 비어 있는 `public` 스키마를 지운다. 덤프가 `CREATE SCHEMA public` 을 담고 있기 때문이다.
- 실행 위치는 GitHub Actions `.github/workflows/scheduled-jobs.yml` 의 `postgres-backup` 작업(매시 정각, `postgres:18` 컨테이너)이다. Cloudflare Workers 는 `pg_dump` 를 실행할 수 없고, 노트북 스케줄러는 노트북이 꺼지면 멈춘다.
- 운영 접속 계정은 `cobil_backup`(마이그레이션 0077: `pg_read_all_data`+RLS 우회, 쓰기 권한 없음)이다. GitHub 비밀 `BACKUP_DATABASE_URL` 에 `cobil_backup.<프로젝트 ref>` 계정의 세션 풀러(5432) 주소를 넣고, 쿼리는 `sslmode=verify-full&sslrootcert=ops/db/supabase-prod-ca-2021.crt` 로 한다. 인증서는 저장소에 들어 있는 Supabase 공개 CA 다.
- `cobil_backup` 은 쓰지 못하므로 `BACKUP_RECORD_COMPANY_ID` 비밀은 만들지 않는다. 값이 있으면 `app.backup_run` 기록이 권한 오류로 실패해 백업 전체가 실패한다. 성공 기록은 R2 의 매니페스트다.
```

### §6 REPORT_PGR180-BKSCOPE1.md
레인 루트에 만든다. 담을 것: §0 의 실패 it 이름, verify 의 각 명령 결과(통과 시험 수), 바꾼 파일과 줄 수, 아래 커밋 해시.

### §7 커밋
verify 가 exit 0 일 때만 아래 한 줄로 커밋한다. PLAN.md 는 커밋에 넣지 않는다.
git commit -m "fix(backup): PGR180-BKSCOPE1 백업 범위를 app·public+pgcrypto 로 고정해 복구 가능하게, 샌드박스 빈 public 제거, 매시 백업은 cobil_backup 주소 사용"

## 금지
- tests/pg/backup_restore_safety.test.ts·tests/pg/backup_restore.test.ts·tests/pg/w4_z_backup.test.ts·src/server/backup/*.unit.test.ts 를 고치지 않는다. 시험이 실패하면 단언을 바꾸지 말고 실패 줄을 REPORT 에 적고 멈춘다.
- assertEmptyDatabase(src/server/backup/databaseSafety.ts:31-33)를 백업 범위로 좁히지 않는다(관리용 DB·샌드박스에 어떤 스키마든 표가 있으면 거부하는 안전장치다).
- `DROP SCHEMA public` 에 CASCADE 를 붙이지 않는다(비어 있지 않으면 실패해야 한다). §2-5 블록의 DROP 은 createSandbox 가 방금 만든 name 에만 쓴다.
- runPgRestore 에 `--clean`·`-L`·`--schema` 인자를 더하지 않는다. pg_dump 에 `--exclude-schema`·`-t`·`--strict-names` 를 쓰지 않는다.
- .github/workflows/scheduled-jobs.yml 의 :55 밖 줄을 고치지 않는다(백업 보존·cron 작업 포함).
- src/server/backup/ 아래 다른 파일(backupService.ts·restoreService.ts·auditLog.ts·pgConnection.ts 등)과 scripts/backup/ 아래 파일을 고치지 않는다.
- ops/db/supabase-prod-ca-2021.crt 는 계약 커밋에 이미 들어 있다. 고치거나 지우지 않는다.
- 운영 DB·.env·A:/lanes/_secrets 에 접속하거나 읽지 않는다. --no-verify·--force 를 쓰지 않는다.
