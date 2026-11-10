import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, seedPlatformOperators } from './fixtures/pgr2a_seed';

describe('W4 AD-U1: operator_audit_read and operator_audit_search in real PG', () => {
  const database = `cobil_pgtest_w4_adu1_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let admin: Client;
  let seed: SeedData;
  let operators: Awaited<ReturnType<typeof seedPlatformOperators>>;
  let created = false;

  beforeAll(async () => {
    await setupAuthEnv();
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`CREATE DATABASE ${database}`);
      created = true;
    } finally {
      await cluster.end();
    }
    await migrate({ database, pgConfig: config });
    admin = new Client({ ...config, database });
    await admin.connect();
    await admin.query('ALTER ROLE cobil_admin LOGIN');
    seed = await seedTestData(admin);
    operators = await seedPlatformOperators(admin);
  });

  afterAll(async () => {
    await admin?.end();
    if (!created) return;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`);
    } finally {
      await cluster.end();
    }
  });

  it('(a) ACTIVE operator gets 3 audit rows in created_at DESC order with operator_name', async () => {
    await admin.query(`
      INSERT INTO app.operator_audit (operator_id, company_id, action, succeeded, created_at)
      VALUES
        ($1, $2, 'ACTION_OLD', true, clock_timestamp() - interval '20 seconds'),
        ($1, $2, 'ACTION_MID', true, clock_timestamp() - interval '10 seconds'),
        ($1, $2, 'ACTION_NEW', true, clock_timestamp());
    `, [operators.operatorActiveId, seed.companyAId]);

    const res = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 10, NULL)',
      [operators.operatorActiveAuthUserId],
    );
    expect(res.rows.length).toBe(3);
    expect(res.rows[0].action).toBe('ACTION_NEW');
    expect(res.rows[1].action).toBe('ACTION_MID');
    expect(res.rows[2].action).toBe('ACTION_OLD');
    expect(res.rows[0].operator_name).toBe('운영자-활성');
  });

  it('(b) non-operator and SUSPENDED operator get 0 rows', async () => {
    const nonOp = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 10, NULL)',
      [randomUUID()],
    );
    expect(nonOp.rows.length).toBe(0);

    const suspended = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 10, NULL)',
      [operators.operatorSuspendedAuthUserId],
    );
    expect(suspended.rows.length).toBe(0);
  });

  it('(c) p_limit 0, -1, 1000 clamped to 1, 1, 200 rows', async () => {
    await admin.query(`
      INSERT INTO app.operator_audit (operator_id, company_id, action, succeeded, created_at)
      SELECT $1, $2, 'BULK_' || i, true, clock_timestamp() + (i || ' milliseconds')::interval
      FROM generate_series(1, 205) i;
    `, [operators.operatorActiveId, seed.companyAId]);

    const zero = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 0, NULL)',
      [operators.operatorActiveAuthUserId],
    );
    expect(zero.rows.length).toBe(1);

    const neg = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, -1, NULL)',
      [operators.operatorActiveAuthUserId],
    );
    expect(neg.rows.length).toBe(1);

    const over = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 1000, NULL)',
      [operators.operatorActiveAuthUserId],
    );
    expect(over.rows.length).toBe(200);
  });

  it('(d) keyset pagination with p_before and p_before_id without overlap', async () => {
    const page1 = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, NULL, NULL, 2, NULL)',
      [operators.operatorActiveAuthUserId],
    );
    expect(page1.rows.length).toBe(2);
    const last = page1.rows[1];

    const page2 = await admin.query(
      'SELECT * FROM app.operator_audit_search($1::uuid, $2::timestamptz, $3::uuid, 2, NULL)',
      [operators.operatorActiveAuthUserId, last.created_at, last.id],
    );
    expect(page2.rows.length).toBe(2);

    const p1Ids = page1.rows.map((r: any) => r.id);
    const p2Ids = page2.rows.map((r: any) => r.id);
    expect(p1Ids.some((id: string) => p2Ids.includes(id))).toBe(false);
  });

  it('(e) record_operator_audit_target validation for target_type, target_id, details', async () => {
    const ok = await admin.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit_target($1::uuid, $2::uuid, $3::text, $4::boolean, $5::text, $6::text, $7::text) AS recorded',
      [operators.operatorActiveId, seed.companyAId, 'VALID_TARGET', true, 'company', 'C-1', 'x'],
    );
    expect(ok.rows[0].recorded).toBe(true);
    const row = await admin.query('SELECT target_type, target_id, details FROM app.operator_audit WHERE action = $1', ['VALID_TARGET']);
    expect(row.rows[0]).toEqual({ target_type: 'company', target_id: 'C-1', details: 'x' });

    const longDetails = 'a'.repeat(501);
    const failDetails = await admin.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit_target($1::uuid, $2::uuid, $3::text, $4::boolean, $5::text, $6::text, $7::text) AS recorded',
      [operators.operatorActiveId, seed.companyAId, 'FAIL_DETAILS', true, 'company', 'C-2', longDetails],
    );
    expect(failDetails.rows[0].recorded).toBe(false);
    const checkNoRow1 = await admin.query('SELECT 1 FROM app.operator_audit WHERE action = $1', ['FAIL_DETAILS']);
    expect(checkNoRow1.rows.length).toBe(0);

    const badType = await admin.query<{ recorded: boolean }>(
      'SELECT app.record_operator_audit_target($1::uuid, $2::uuid, $3::text, $4::boolean, $5::text, $6::text, $7::text) AS recorded',
      [operators.operatorActiveId, seed.companyAId, 'FAIL_TYPE', true, 'Company!', 'C-3', 'valid details'],
    );
    expect(badType.rows[0].recorded).toBe(false);
    const checkNoRow2 = await admin.query('SELECT 1 FROM app.operator_audit WHERE action = $1', ['FAIL_TYPE']);
    expect(checkNoRow2.rows.length).toBe(0);
  });

  it('(f) cobil_app direct SELECT is revoked (permission denied)', async () => {
    const appClient = new Client({ ...config, database, user: 'cobil_app' });
    await appClient.connect();
    try {
      await expect(appClient.query('SELECT * FROM app.operator_audit')).rejects.toThrow(/permission denied/i);
    } finally {
      await appClient.end();
    }
  });
});
