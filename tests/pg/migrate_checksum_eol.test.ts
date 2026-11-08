import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { migrate } from '../../scripts/db/migrate.mjs';

describe('tests/pg/migrate_checksum_eol.test.ts — 마이그레이션 체크섬 줄바꿈(LF/CRLF) 정규화 검증', () => {
  const testDbName = `cobil_pgtest_migeol_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let tmpMigrationsDir: string;

  beforeAll(async () => {
    tmpMigrationsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil_migrate_eol_'));

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();
  });

  afterAll(async () => {
    if (tmpMigrationsDir && fs.existsSync(tmpMigrationsDir)) {
      fs.rmSync(tmpMigrationsDir, { recursive: true, force: true });
    }
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('LF 로 적용된 DB 에 CRLF 로 된 마이그레이션 파일을 다시 migrate 해도 통과', async () => {
    const migrationFile = path.join(tmpMigrationsDir, '0001_dummy.sql');
    const lfContent = 'CREATE TABLE IF NOT EXISTS public.eol_test_tab (id serial PRIMARY KEY, val text);\n';
    fs.writeFileSync(migrationFile, lfContent, 'utf8');

    const result1 = await migrate({
      database: testDbName,
      pgConfig: adminConfig,
      migrationsDir: tmpMigrationsDir,
    });
    expect(result1.appliedCount).toBe(1);

    const crlfContent = 'CREATE TABLE IF NOT EXISTS public.eol_test_tab (id serial PRIMARY KEY, val text);\r\n';
    fs.writeFileSync(migrationFile, crlfContent, 'utf8');

    const result2 = await migrate({
      database: testDbName,
      pgConfig: adminConfig,
      migrationsDir: tmpMigrationsDir,
    });
    expect(result2.appliedCount).toBe(0);
  });

  it('CRLF 로 적용 기록된 DB(구버전 기록)에 LF 마이그레이션 파일을 다시 migrate 해도 통과', async () => {
    const migrationFile = path.join(tmpMigrationsDir, '0001_dummy.sql');
    const crlfContent = 'CREATE TABLE IF NOT EXISTS public.eol_test_tab (id serial PRIMARY KEY, val text);\r\n';
    const crlfHash = crypto.createHash('sha256').update(crlfContent).digest('hex');

    const client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();
    await client.query(
      'UPDATE public.schema_migrations SET checksum = $1 WHERE version = $2',
      [crlfHash, '0001_dummy.sql']
    );
    await client.end();

    const lfContent = 'CREATE TABLE IF NOT EXISTS public.eol_test_tab (id serial PRIMARY KEY, val text);\n';
    fs.writeFileSync(migrationFile, lfContent, 'utf8');

    const result = await migrate({
      database: testDbName,
      pgConfig: adminConfig,
      migrationsDir: tmpMigrationsDir,
    });
    expect(result.appliedCount).toBe(0);
  });

  it('줄바꿈 외에 실제 내용이 변경되면 checksum mismatch 예외 발생', async () => {
    const migrationFile = path.join(tmpMigrationsDir, '0001_dummy.sql');
    const modifiedContent = 'CREATE TABLE IF NOT EXISTS public.eol_test_tab (id serial PRIMARY KEY, val_mod text);\n';
    fs.writeFileSync(migrationFile, modifiedContent, 'utf8');

    await expect(
      migrate({
        database: testDbName,
        pgConfig: adminConfig,
        migrationsDir: tmpMigrationsDir,
      })
    ).rejects.toThrow(/checksum mismatch/i);
  });
});
