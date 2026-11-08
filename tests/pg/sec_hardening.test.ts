import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../scripts/db/migrate.mjs';

// 0003~0006의 GRANT EXECUTE ... TO cobil_app 대상 전체.
const grantedFunctions = [
  'app.resolve_identity(uuid)',
  'app.start_impersonation(uuid, uuid, bytea, text[], integer)',
  'app.record_impersonation_read(uuid, uuid, text, uuid, text)',
  'app.end_impersonation(uuid, uuid, uuid)',
  'app.count_references(regclass, uuid, uuid)',
  'app.next_document_no(text, uuid, date)',
  'app.seed_retention_defaults(uuid)',
  'app.claim_realtime_signals(integer)',
  'app.complete_realtime_signal(uuid, uuid, boolean)',
  'app.store_exchange_rates(date, jsonb, text)',
  'app.emit_realtime_signal()',
];

describe('PGR11-SECFIX: 함수 권한 및 search_path 보안 회귀', () => {
  const database = `cobil_pgtest_sechard_${randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let client: Client;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${database}`);
    } finally {
      await admin.end();
    }

    await migrate({ database, pgConfig: adminConfig });
    client = new Client({ ...adminConfig, database });
    await client.connect();
  });

  afterAll(async () => {
    if (client) await client.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  });

  it('모든 SECURITY DEFINER 함수의 PUBLIC 실행을 차단한다', async () => {
    const { rows } = await client.query<{
      signature: string; public_execute: boolean;
    }>(`
      SELECT p.oid::regprocedure::text AS signature,
             has_function_privilege('public', p.oid, 'EXECUTE') AS public_execute
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND p.prosecdef
      ORDER BY signature
    `);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter(row => row.public_execute).map(row => row.signature)).toEqual([]);
  });

  it('count_references를 포함한 모든 SECURITY DEFINER 함수의 search_path를 고정한다', async () => {
    const { rows } = await client.query<{
      name: string; signature: string; proconfig: string[] | null;
    }>(`
      SELECT p.proname AS name, p.oid::regprocedure::text AS signature, p.proconfig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'app' AND p.prosecdef
      ORDER BY signature
    `);
    expect(rows.some(row => row.name === 'count_references')).toBe(true);
    expect(rows.filter(row => !row.proconfig?.some(value => value.startsWith('search_path=')))
      .map(row => row.signature)).toEqual([]);
  });

  it('app의 일반 및 파티션 테이블 모두 RLS를 활성화한다', async () => {
    const { rows } = await client.query<{ name: string; relrowsecurity: boolean }>(`
      SELECT c.relname AS name, c.relrowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')
      ORDER BY c.relname
    `);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter(row => !row.relrowsecurity).map(row => row.name)).toEqual([]);
  });

  it('마이그레이션 이후 postgres가 만든 함수도 PUBLIC 실행을 차단한다', async () => {
    const session = await client.query('SELECT current_user AS name');
    expect(session.rows[0].name).toBe('postgres');
    await client.query("CREATE FUNCTION app.__sec_probe() RETURNS integer LANGUAGE sql AS 'SELECT 1'");
    try {
      const { rows } = await client.query(`
        SELECT has_function_privilege('public', 'app.__sec_probe()', 'EXECUTE') AS allowed
      `);
      expect(rows[0].allowed).toBe(false);
    } finally {
      await client.query('DROP FUNCTION app.__sec_probe()');
    }
  });

  it.each(grantedFunctions)('cobil_app의 기존 실행 권한을 유지한다: %s', async signature => {
    const { rows } = await client.query(`
      SELECT has_function_privilege('cobil_app', $1::regprocedure, 'EXECUTE') AS allowed
    `, [signature]);
    expect(rows[0].allowed).toBe(true);
  });
});
