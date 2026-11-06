import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { migrate } from '../../scripts/db/migrate.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

describe('scripts/db/migrate.mjs', () => {
  const testDbName = `cobil_pgtest_migrate_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName}`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();
  });

  afterAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName}`);
    await admin.end();
  });

  it('빈 DB 적용 성공', async () => {
    const result = await migrate({
      database: testDbName,
      pgConfig: adminConfig,
    });
    expect(result.appliedCount).toBeGreaterThanOrEqual(1);

    const client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();
    const rows = await client.query('SELECT * FROM public.schema_migrations');
    await client.end();
    expect(rows.rows.length).toBe(result.appliedCount);
  });

  it('두 번째 실행은 0건', async () => {
    const result = await migrate({
      database: testDbName,
      pgConfig: adminConfig,
    });
    expect(result.appliedCount).toBe(0);
  });

  it('체크섬 변경 시 실패', async () => {
    const client = new Client({ ...adminConfig, database: testDbName });
    await client.connect();
    await client.query("UPDATE public.schema_migrations SET checksum = 'corrupted_hash' WHERE version = '0001_init.sql'");
    await client.end();

    await expect(
      migrate({
        database: testDbName,
        pgConfig: adminConfig,
      })
    ).rejects.toThrow(/checksum/i);
  });
});
