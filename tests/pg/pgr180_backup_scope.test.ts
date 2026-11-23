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
});
