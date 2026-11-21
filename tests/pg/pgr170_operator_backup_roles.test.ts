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
  'app.record_operator_audit_target(uuid,uuid,text,boolean,text,text,text)',
  'app.operator_company_context(uuid,uuid)',
  'app.operator_audit_search(uuid,timestamp with time zone,uuid,integer,uuid)',
  'app.verify_totp_rate_limit(uuid,bigint)',
  'app.operator_totp_status(uuid,bigint)',
  'app.record_totp_result(uuid,bigint,boolean)',
  'app.complete_operator_mfa(uuid,bigint,uuid,text)',
  'app.operator_mfa_session_time(uuid,uuid)',
  'app.operator_refund_begin(uuid,uuid,text)',
  'app.operator_refund_finish(uuid,text,text,text)',
  'app.operator_refund_mark_checked(uuid)',
  'app.operator_refund_stuck(interval,integer)',
  'app.operator_set_platform_setting(uuid,text,jsonb)',
];

const MEMBERSHIP_SQL = `SELECT m.rolname AS member, r.rolname AS role, am.inherit_option, am.set_option, am.admin_option
  FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
  WHERE m.rolname IN ('cobil_operator', 'cobil_backup') ORDER BY 1, 2`;

const EXPECTED_MEMBERSHIP = [
  { member: 'cobil_backup', role: 'pg_read_all_data', inherit_option: true, set_option: false, admin_option: false },
  { member: 'cobil_operator', role: 'cobil_admin', inherit_option: true, set_option: false, admin_option: false },
];

describe('PGR170-CADM1: 관리자 앱 로그인 역할 cobil_operator · 백업 읽기 역할 cobil_backup', () => {
  const database = `cobil_pgtest_cadm1_${randomBytes(4).toString('hex')}`;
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

  it('(a) cobil_operator 는 로그인만 되고 다른 특권이 없다', async () => {
    const res = await admin.query(
      `SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname = 'cobil_operator'`,
    );
    expect(res.rows).toEqual([
      { rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false },
    ]);
  });

  it('(b) cobil_backup 은 로그인·RLS 우회만 있고 다른 특권이 없다', async () => {
    const res = await admin.query(
      `SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname = 'cobil_backup'`,
    );
    expect(res.rows).toEqual([
      { rolcanlogin: true, rolsuper: false, rolbypassrls: true, rolcreaterole: false, rolcreatedb: false, rolreplication: false },
    ]);
  });

  it('(c) 소속은 cobil_operator→cobil_admin, cobil_backup→pg_read_all_data 하나씩이고 상속만 된다', async () => {
    const res = await admin.query(MEMBERSHIP_SQL);
    expect(res.rows).toEqual(EXPECTED_MEMBERSHIP);
  });

  it('(d) cobil_app 은 운영자·백업 역할 어디에도 소속되지 않는다', async () => {
    const res = await admin.query(
      `SELECT r.rolname FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
       WHERE m.rolname = 'cobil_app' AND r.rolname IN ('cobil_admin', 'cobil_operator', 'cobil_backup', 'pg_read_all_data')`,
    );
    expect(res.rows).toEqual([]);
  });

  it.each(OPERATOR_FUNCS)('(e) %s: cobil_operator 만 실행할 수 있다', async (signature) => {
    const res = await admin.query<{ op: boolean; app: boolean; backup: boolean }>(
      `SELECT
        has_function_privilege('cobil_operator', $1::regprocedure::oid, 'EXECUTE') AS op,
        has_function_privilege('cobil_app', $1::regprocedure::oid, 'EXECUTE') AS app,
        has_function_privilege('cobil_backup', $1::regprocedure::oid, 'EXECUTE') AS backup`,
      [signature],
    );
    expect(res.rows[0]).toEqual({ op: true, app: false, backup: false });
  });

  it('(f) 이름에 operator·totp 가 든 app 보안 정의 함수 중 cobil_app 이 실행할 수 있는 것은 없다', async () => {
    const res = await admin.query(
      `SELECT p.oid::regprocedure::text AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'app' AND p.prosecdef AND (p.proname LIKE '%operator%' OR p.proname LIKE '%totp%')
         AND has_function_privilege('cobil_app', p.oid, 'EXECUTE') ORDER BY 1`,
    );
    expect(res.rows).toEqual([]);
  });

  it('(g) cobil_operator 는 app 표·뷰를 직접 읽거나 쓸 수 없다', async () => {
    const res = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p', 'v', 'm')
         AND (has_table_privilege('cobil_operator', c.oid, 'SELECT') OR has_table_privilege('cobil_operator', c.oid, 'INSERT')
           OR has_table_privilege('cobil_operator', c.oid, 'UPDATE') OR has_table_privilege('cobil_operator', c.oid, 'DELETE'))
       ORDER BY 1`,
    );
    expect(res.rows).toEqual([]);
  });

  it('(h) cobil_backup 은 모든 app 표를 읽을 수 있고 어떤 표에도 쓸 수 없다', async () => {
    const unreadable = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT has_table_privilege('cobil_backup', c.oid, 'SELECT') ORDER BY 1`,
    );
    expect(unreadable.rows).toEqual([]);
    const writable = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')
         AND (has_table_privilege('cobil_backup', c.oid, 'INSERT') OR has_table_privilege('cobil_backup', c.oid, 'UPDATE')
           OR has_table_privilege('cobil_backup', c.oid, 'DELETE') OR has_table_privilege('cobil_backup', c.oid, 'TRUNCATE'))
       ORDER BY 1`,
    );
    expect(writable.rows).toEqual([]);
    const total = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')`,
    );
    expect(total.rows[0].n).toBeGreaterThan(100);
  });

  it('(i) SET ROLE cobil_operator: 운영자 함수는 실행되고 표 직접 읽기는 42501 로 거부된다', async () => {
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_operator');
      const res = await admin.query<{ company: { id: string; name: string } }>(
        'SELECT app.operator_company_context($1, $2) AS company',
        [operators.operatorActiveAuthUserId, seed.companyAId],
      );
      expect(res.rows[0].company).toMatchObject({ id: seed.companyAId, name: '테스트회사A' });
    } finally {
      await admin.query('ROLLBACK');
    }

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_operator');
      let code = '';
      try {
        await admin.query('SELECT 1 FROM app.company LIMIT 1');
      } catch (err: any) {
        code = err.code;
      }
      expect(code).toBe('42501');
    } finally {
      await admin.query('ROLLBACK');
    }
  });

  it('(j) SET ROLE cobil_backup: RLS 를 넘어 모든 회사 행을 읽고 쓰기는 42501 로 거부된다', async () => {
    const all = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM app.company');
    expect(all.rows[0].n).toBeGreaterThanOrEqual(2);

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_backup');
      const seen = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM app.company');
      expect(seen.rows[0].n).toBe(all.rows[0].n);
    } finally {
      await admin.query('ROLLBACK');
    }

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_backup');
      let code = '';
      try {
        await admin.query('UPDATE app.company SET id = id WHERE id = $1', [seed.companyAId]);
      } catch (err: any) {
        code = err.code;
      }
      expect(code).toBe('42501');
    } finally {
      await admin.query('ROLLBACK');
    }
  });

  it('(k) 0077 을 다시 실행해도 오류가 없고 소속은 그대로다', async () => {
    const migPath = path.resolve(process.cwd(), 'db/migrations/0077_operator_backup_roles.sql');
    const sql = fs.readFileSync(migPath, 'utf8');
    await expect(admin.query(sql)).resolves.toBeDefined();
    const res = await admin.query(MEMBERSHIP_SQL);
    expect(res.rows).toEqual(EXPECTED_MEMBERSHIP);
  });
});
