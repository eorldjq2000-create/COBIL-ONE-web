import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, seedPlatformOperators } from './fixtures/pgr2a_seed';

const OPERATOR_FUNCS = [
  'app.record_operator_audit(uuid,uuid,text,boolean)',
  'app.operator_company_context(uuid,uuid)',
  'app.verify_totp_rate_limit(uuid,bigint)',
  'app.operator_totp_status(uuid,bigint)',
  'app.record_totp_result(uuid,bigint,boolean)',
  'app.complete_operator_mfa(uuid,bigint,uuid,text)',
  'app.operator_mfa_session_time(uuid,uuid)',
  'app.record_operator_audit_target(uuid,uuid,text,boolean,text,text,text)',
  'app.operator_audit_search(uuid,timestamp with time zone,uuid,integer,uuid)',
];

describe('PGR35-CADM: cobil_admin role split & operator security definer permissions', () => {
  const database = `cobil_pgtest_cadm_${randomBytes(4).toString('hex')}`;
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

  it.each(OPERATOR_FUNCS)('(a) %s: cobil_app has no EXECUTE, cobil_admin has EXECUTE', async (signature) => {
    const res = await admin.query<{ app_exec: boolean; adm_exec: boolean }>(
      `SELECT
        has_function_privilege('cobil_app', $1::regprocedure::oid, 'EXECUTE') AS app_exec,
        has_function_privilege('cobil_admin', $1::regprocedure::oid, 'EXECUTE') AS adm_exec`,
      [signature],
    );
    expect(res.rows[0].app_exec).toBe(false);
    expect(res.rows[0].adm_exec).toBe(true);
  });

  it('(b) resolve_identity retained for both; begin_impersonation preserved for cobil_app', async () => {
    const resolve = await admin.query<{ app_exec: boolean; adm_exec: boolean }>(
      `SELECT
        has_function_privilege('cobil_app', 'app.resolve_identity(uuid)'::regprocedure::oid, 'EXECUTE') AS app_exec,
        has_function_privilege('cobil_admin', 'app.resolve_identity(uuid)'::regprocedure::oid, 'EXECUTE') AS adm_exec`,
    );
    expect(resolve.rows[0].app_exec).toBe(true);
    expect(resolve.rows[0].adm_exec).toBe(true);

    const imp = await admin.query<{ app_exec: boolean }>(
      `SELECT has_function_privilege('cobil_app', 'app.begin_impersonation(uuid)'::regprocedure::oid, 'EXECUTE') AS app_exec`,
    );
    expect(imp.rows[0].app_exec).toBe(true);
  });

  it('(c) cobil_admin has no direct table privilege on app tables', async () => {
    const tables = ['app.company', 'app.member', 'app.platform_operator', 'app.operator_audit', 'app.audit_event'];
    const privs = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
    for (const table of tables) {
      for (const priv of privs) {
        const res = await admin.query<{ has_priv: boolean }>(
          `SELECT has_table_privilege('cobil_admin', $1, $2) AS has_priv`,
          [table, priv],
        );
        expect(res.rows[0].has_priv).toBe(false);
      }
    }
  });

  it('(d) operator_company_context rejects cobil_app with 42501 and succeeds for cobil_admin', async () => {
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_app');
      let rejectedCode = '';
      try {
        await admin.query('SELECT app.operator_company_context($1, $2)', [operators.operatorActiveAuthUserId, seed.companyAId]);
      } catch (err: any) {
        rejectedCode = err.code;
      }
      expect(rejectedCode).toBe('42501');
    } finally {
      await admin.query('ROLLBACK');
    }

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_admin');
      const res = await admin.query<{ company: { id: string; name: string } }>(
        'SELECT app.operator_company_context($1, $2) AS company',
        [operators.operatorActiveAuthUserId, seed.companyAId],
      );
      expect(res.rows[0].company).toMatchObject({ id: seed.companyAId, name: '테스트회사A' });
    } finally {
      await admin.query('ROLLBACK');
    }
  });

  it('(e) cobil_admin has nobypassrls and nosuperuser', async () => {
    const res = await admin.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'cobil_admin'`,
    );
    expect(res.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it('(f) migration 0042 is idempotent and can be safely re-executed', async () => {
    const migPath = path.resolve(process.cwd(), 'db/migrations/0042_operator_role_split.sql');
    const sql = fs.readFileSync(migPath, 'utf8');
    await expect(admin.query(sql)).resolves.toBeDefined();
  });
});
