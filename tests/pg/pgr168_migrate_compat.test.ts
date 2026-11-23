import { afterAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adminConfig } from './fixtures/pgr3_0_fixture';
// @ts-expect-error .mjs module without d.ts
import { isMainModule, migrate } from '../../scripts/db/migrate.mjs';
// @ts-expect-error .mjs module without d.ts
import { prepareCompat } from '../../scripts/db/compat-prep.mjs';

describe('PGR168-DBFIX: migrate compat & Windows/SQLSTATE/pgcrypto', () => {
  const createdDbs: string[] = [];

  async function createTempDb(): Promise<string> {
    const db = `cobil_pgtest_pgr168_${crypto.randomBytes(8).toString('hex')}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${db}`);
      createdDbs.push(db);
      return db;
    } finally {
      await admin.end();
    }
  }

  afterAll(async () => {
    if (createdDbs.length === 0) return;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      for (const db of createdDbs) {
        await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
      }
    } finally {
      await admin.end();
    }
  });

  it('isMainModule: Windows 경로', () => {
    expect(isMainModule('A:\\lanes\\x\\scripts\\db\\migrate.mjs', 'file:///A:/lanes/x/scripts/db/migrate.mjs', true)).toBe(true);
    expect(isMainModule('a:\\lanes\\x\\scripts\\db\\migrate.mjs', 'file:///A:/lanes/x/scripts/db/migrate.mjs', true)).toBe(true);
    expect(isMainModule('A:\\lanes\\x\\scripts\\db\\other.mjs', 'file:///A:/lanes/x/scripts/db/migrate.mjs', true)).toBe(false);
    expect(path.win32.resolve(new URL('file:///A:/lanes/x/scripts/db/migrate.mjs').pathname)).not.toBe(
      'A:\\lanes\\x\\scripts\\db\\migrate.mjs'
    );
  });

  it('isMainModule: POSIX 경로', () => {
    expect(isMainModule('/repo/scripts/db/migrate.mjs', 'file:///repo/scripts/db/migrate.mjs', false)).toBe(true);
    expect(isMainModule(undefined, 'file:///repo/x.mjs', false)).toBe(false);
  });

  it('SQLSTATE 보존', async () => {
    const db = await createTempDb();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pgr168-'));
    fs.writeFileSync(path.join(dir, '0001_bad.sql'), 'selec 1;', 'utf8');
    let caught: unknown;
    try {
      await migrate({ database: db, pgConfig: adminConfig, migrationsDir: dir });
    } catch (err) {
      caught = err;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    expect(caught).toBeInstanceOf(Error);
    const e = caught as Error & { code?: string; file?: string; cause?: unknown };
    expect(e.code).toBe('42601');
    expect(e.file).toBe('0001_bad.sql');
    expect(e.message.startsWith('Failed to apply migration 0001_bad.sql:')).toBe(true);
    expect(e.cause).toBeInstanceOf(Error);

    const c = new Client({ ...adminConfig, database: db });
    await c.connect();
    try {
      const r = await c.query('select count(*)::int as cnt from public.schema_migrations');
      expect(r.rows[0].cnt).toBe(0);
    } finally {
      await c.end();
    }
  });

  it('Supabase 형 새 DB: pgcrypto 가 extensions 에 있어도 전체 적용', async () => {
    const db = await createTempDb();
    const c = new Client({ ...adminConfig, database: db });
    await c.connect();
    try {
      await c.query('create schema extensions; create extension pgcrypto with schema extensions;');
    } finally {
      await c.end();
    }

    await migrate({ database: db, pgConfig: adminConfig });

    const c2 = new Client({ ...adminConfig, database: db });
    await c2.connect();
    try {
      const ext = await c2.query(
        `select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto'`
      );
      expect(ext.rows[0].nspname).toBe('extensions');

      const migCount = await c2.query('select count(*)::int as cnt from public.schema_migrations');
      const expectedFiles = fs.readdirSync(path.resolve(process.cwd(), 'db/migrations')).filter((f) => f.endsWith('.sql')).length;
      expect(migCount.rows[0].cnt).toBe(expectedFiles);

      const u = await c2.query('select app.uuidv7()::text as u');
      expect(u.rows[0].u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    } finally {
      await c2.end();
    }
  });

  it('uuidv7 속성과 난수', async () => {
    const db = await createTempDb();
    await migrate({ database: db, pgConfig: adminConfig });
    const c = new Client({ ...adminConfig, database: db });
    await c.connect();
    try {
      const proc = await c.query(
        `select p.prosrc, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app' and p.proname='uuidv7'`
      );
      expect(proc.rows[0].prosrc).not.toContain('gen_random_bytes');
      expect(proc.rows[0].prosecdef).toBe(true);
      expect(proc.rows[0].proconfig).toContain('search_path=pg_catalog, app');

      const rand = await c.query(
        `select count(distinct u) as n, bool_and(u::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') as ok from (select app.uuidv7() u from generate_series(1,2000)) s`
      );
      expect(Number(rand.rows[0].n)).toBe(2000);
      expect(rand.rows[0].ok).toBe(true);

      const one = await c.query('select app.uuidv7()::text as u');
      const ts = parseInt(one.rows[0].u.replace(/-/g, '').slice(0, 12), 16);
      expect(Math.abs(ts - Date.now())).toBeLessThanOrEqual(10000);
    } finally {
      await c.end();
    }
  });

  it('prepareCompat: 비슈퍼유저는 소유자 역할에 SET·INHERIT 를 스스로 받는다', async () => {
    const hex = crypto.randomBytes(6).toString('hex');
    const crRole = `pgr168_cr_${hex}`;
    const ownerRole = `pgr168_owner_${hex}`;
    const pw = crypto.randomBytes(16).toString('hex');
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    let crClient: Client | undefined;
    try {
      await admin.query(`create role ${crRole} login createrole nosuperuser password ${admin.escapeLiteral(pw)}`);
      crClient = new Client({ host: '127.0.0.1', port: 5432, user: crRole, password: pw, database: 'postgres' });
      await crClient.connect();
      const r1 = await prepareCompat(crClient, { pending: ['0001_init.sql'], ownerRole });
      const r2 = await prepareCompat(crClient, { pending: ['0001_init.sql'], ownerRole });
      expect(r1.superuser).toBe(false);
      expect(r2.superuser).toBe(false);

      const mem = await admin.query(
        `select 1 from pg_auth_members where roleid = $1::regrole and member = $2::regrole and set_option and inherit_option`,
        [ownerRole, crRole]
      );
      expect(mem.rowCount).toBeGreaterThanOrEqual(1);
      const rol = await admin.query(`select rolcanlogin from pg_roles where rolname = $1`, [ownerRole]);
      expect(rol.rows[0].rolcanlogin).toBe(false);
    } finally {
      if (crClient) await crClient.end();
      await admin.query(`drop role if exists ${ownerRole}`);
      await admin.query(`drop role if exists ${crRole}`);
      await admin.end();
    }
  });

  it('prepareCompat: 슈퍼유저는 역할을 만들지 않는다', async () => {
    const hex = crypto.randomBytes(6).toString('hex');
    const ownerRole = `pgr168_none_${hex}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      const r = await prepareCompat(admin, { pending: ['0001_init.sql'], ownerRole });
      expect(r.superuser).toBe(true);
      const rol = await admin.query(`select 1 from pg_roles where rolname = $1`, [ownerRole]);
      expect(rol.rowCount).toBe(0);
    } finally {
      await admin.end();
    }
  });
});
