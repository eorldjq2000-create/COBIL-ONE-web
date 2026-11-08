import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as pgCommand from '../../src/server/backup/pgCommand';
import { runBackup } from '../../src/server/backup/backupService';
import { runRestoreDrill } from '../../src/server/backup/restoreService';
import { resolveStore } from '../../src/server/backup/storeHelper';
import { computeSha256 } from '../../src/server/backup/crypto';

describe('PGR13-OPSFIX restore safety', () => {
  const suffix = crypto.randomBytes(6).toString('hex');
  const sourceDb = `cobil_test_safety_src_${suffix}`;
  const targetDb = `cobil_test_safety_tgt_${suffix}`;
  const sourceUrl = `postgres://postgres@127.0.0.1:5432/${sourceDb}`;
  const targetUrl = `postgres://postgres@127.0.0.1:5432/${targetDb}`;
  const companyId = crypto.randomUUID();
  const encryptionKey = crypto.randomBytes(32).toString('base64');
  let storageDir: string;
  let backup: Awaited<ReturnType<typeof runBackup>>;
  const query = async (database: string, sql: string, values: unknown[] = []) => {
    const client = new Client({ host: '127.0.0.1', user: 'postgres', database });
    await client.connect();
    try { return await client.query(sql, values); } finally { await client.end(); }
  };
  const options = () => ({ companyId, backupRunId: backup.runId, objectKey: backup.objectKey,
    targetDatabaseUrl: targetUrl, sourceDatabaseUrl: sourceUrl, storageDir, encryptionKey });

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'cobil-safety-'));
    await query('postgres', `CREATE DATABASE ${sourceDb}`);
    await query('postgres', `CREATE DATABASE ${targetDb}`);
    await query(sourceDb, `CREATE SCHEMA app;
      CREATE TABLE app.company (id uuid PRIMARY KEY, legal_name text);
      CREATE TABLE app.tax_unit (id int); CREATE TABLE app.branch (id int);
      CREATE TABLE app.ledger_probe (id int PRIMARY KEY, amount numeric);
      INSERT INTO app.tax_unit VALUES (1); INSERT INTO app.branch VALUES (1);
      INSERT INTO app.ledger_probe VALUES (1, 123.45), (2, 678.90);
      CREATE TABLE app.backup_run (id uuid PRIMARY KEY, company_id uuid, backup_type text,
        started_at timestamptz, completed_at timestamptz, status text, meta jsonb,
        object_key text, size_bytes bigint, checksum text);
      CREATE TABLE app.restore_drill (id uuid PRIMARY KEY, company_id uuid, backup_run_id uuid,
        drilled_at timestamptz, drilled_by uuid, target_environment text, status text,
        restored_row_count bigint, elapsed_seconds int, verification_report jsonb)`);
    await query(sourceDb, 'INSERT INTO app.company VALUES ($1, $2)', [companyId, 'safety fixture']);
    backup = await runBackup({ companyId, databaseUrl: sourceUrl, storageDir, encryptionKey });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await query('postgres', `DROP DATABASE IF EXISTS ${sourceDb} WITH (FORCE)`);
    await query('postgres', `DROP DATABASE IF EXISTS ${targetDb} WITH (FORCE)`);
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  it.each([
    ['query', () => `${sourceUrl}?application_name=safety`],
    ['scheme case', () => sourceUrl.replace('postgres:', 'POSTGRESQL:')],
    ['localhost', () => sourceUrl.replace('127.0.0.1', 'localhost')],
    ['host case', () => sourceUrl.replace('127.0.0.1', 'LOCALHOST')],
    ['default port', () => sourceUrl.replace(':5432', '')],
    ['encoded database', () => sourceUrl.replace(sourceDb, `%63${sourceDb.slice(1)}`)],
  ])('rejects source alias (%s) before restore and preserves source rows', async (_name, alias) => {
    const restore = vi.spyOn(pgCommand, 'runPgRestore').mockResolvedValue(undefined);
    const before = await query(sourceDb, 'SELECT * FROM app.ledger_probe ORDER BY id');
    await expect(runRestoreDrill({ ...options(), targetDatabaseUrl: alias() }))
      .rejects.toThrow(/source|same|identity/i);
    expect(restore).not.toHaveBeenCalled();
    expect((await query(sourceDb, 'SELECT * FROM app.ledger_probe ORDER BY id')).rows).toEqual(before.rows);
  });

  it('rejects any existing user table in the target before restore', async () => {
    const restore = vi.spyOn(pgCommand, 'runPgRestore').mockResolvedValue(undefined);
    await query(targetDb, 'CREATE TABLE public.keep_me (id int); INSERT INTO public.keep_me VALUES (7)');
    try {
      await expect(runRestoreDrill(options())).rejects.toThrow(/empty|table/i);
      expect(restore).not.toHaveBeenCalled();
      expect((await query(targetDb, 'SELECT id FROM public.keep_me')).rows).toEqual([{ id: 7 }]);
    } finally { await query(targetDb, 'DROP TABLE public.keep_me'); }
  });

  it('rejects pg_restore exit code 1', async () => {
    const name = `cobil_restore_drill_${crypto.randomUUID().replace(/-/g, '')}`;
    await query('postgres', `CREATE DATABASE ${name} TEMPLATE template0`);
    try {
      await expect(pgCommand.runPgRestore(Buffer.from('partial dump'), {
        targetDatabaseUrl: targetUrl.replace(targetDb, name),
        pgRestorePath: 'node scripts/backup/fixtures/exit-one.mjs',
      })).rejects.toThrow(/code 1/);
    } finally { await query('postgres', `DROP DATABASE ${name} WITH (FORCE)`); }
  });

  it('records FAILED durably when pg_restore fails', async () => {
    const result = await runRestoreDrill({ ...options(),
      pgRestorePath: 'node scripts/backup/fixtures/exit-one.mjs' });
    expect(result.status).toBe('FAILED');
    expect(result.verificationReport.allMatched).toBe(false);
    const log = await query(sourceDb, 'SELECT status FROM app.restore_drill WHERE id = $1', [result.drillId]);
    expect(log.rows).toEqual([{ status: 'FAILED' }]);
    expect((await query('postgres', 'SELECT 1 FROM pg_database WHERE datname = $1',
      [result.targetEnvironment])).rowCount).toBe(0);
  });

  it('stores every table count and verifies the dump snapshot rather than live source counts', async () => {
    const store = resolveStore(storageDir);
    const manifest = JSON.parse(Buffer.from(await store.get(backup.manifestKey)).toString('utf8'));
    expect(manifest.tableRowCounts['app.ledger_probe']).toBe(2);
    expect(manifest.tableRowCounts['app.restore_drill']).toBe(0);
    await query(sourceDb, 'INSERT INTO app.ledger_probe VALUES (3, 1)');
    try {
      const result = await runRestoreDrill(options());
      expect(result.status, JSON.stringify(result.verificationReport)).toBe('SUCCESS');
      expect(result.verificationReport.verifiedTables['app.ledger_probe'])
        .toEqual({ expected: 2, actual: 2, match: true });
      expect((await query(targetDb, `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND c.relkind IN ('r','p')`)).rowCount).toBe(0);
    } finally { await query(sourceDb, 'DELETE FROM app.ledger_probe WHERE id = 3'); }
  });

  it('fails when a non-core table differs from its manifest count', async () => {
    const actualRestore = pgCommand.runPgRestore;
    vi.spyOn(pgCommand, 'runPgRestore').mockImplementation(async (dump, opts) => {
      await actualRestore(dump, opts);
      const parsed = pgCommand.parseDatabaseUrl(opts.targetDatabaseUrl);
      await query(parsed.database!, 'DELETE FROM app.ledger_probe WHERE id = 2');
    });
    const result = await runRestoreDrill(options());
    expect(result.status).toBe('FAILED');
    expect(result.verificationReport.verifiedTables['app.ledger_probe'])
      .toEqual({ expected: 2, actual: 1, match: false });
    expect((await query(sourceDb, 'SELECT status FROM app.restore_drill WHERE id = $1',
      [result.drillId])).rows).toEqual([{ status: 'FAILED' }]);
  });

  it('authenticates the whole encrypted dump before starting pg_restore', async () => {
    const store = resolveStore(storageDir);
    const original = Buffer.from(await store.get(backup.objectKey));
    const manifestBytes = await store.get(backup.manifestKey);
    const corrupted = Buffer.from(original); corrupted[corrupted.length - 1] ^= 1;
    const manifest = JSON.parse(Buffer.from(manifestBytes).toString('utf8'));
    manifest.checksum = computeSha256(corrupted);
    const restore = vi.spyOn(pgCommand, 'runPgRestore');
    try {
      await store.put(backup.objectKey, corrupted, 'application/octet-stream');
      await store.put(backup.manifestKey, Buffer.from(JSON.stringify(manifest)), 'application/json');
      const result = await runRestoreDrill(options());
      expect(result.status).toBe('FAILED');
      expect(result.verificationReport.notes).toContain('authentication');
      expect(restore).not.toHaveBeenCalled();
      expect((await query(sourceDb, 'SELECT status FROM app.restore_drill WHERE id = $1',
        [result.drillId])).rows).toEqual([{ status: 'FAILED' }]);
    } finally {
      await store.put(backup.objectKey, original, 'application/octet-stream');
      await store.put(backup.manifestKey, manifestBytes, 'application/json');
    }
  });
});
