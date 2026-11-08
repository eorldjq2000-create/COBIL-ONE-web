import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { migrate } from '../../scripts/db/migrate.mjs';
import {
  encryptBackupBuffer,
  decryptBackupBuffer,
  getEncryptionKey,
} from '../../src/server/backup/crypto';
import { filterExpiredBackupKeys } from '../../src/server/backup/retention';
import { runBackup } from '../../src/server/backup/backupService';
import { runRestoreDrill } from '../../src/server/backup/restoreService';
import { resolveStore } from '../../src/server/backup/storeHelper';
import * as pgCommand from '../../src/server/backup/pgCommand';

describe('PGR12-OPS1: Postgres Backup & Restore Drill', () => {
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const sourceDb = `cobil_test_bksrc_${crypto.randomBytes(4).toString('hex')}`;
  const targetDb = `cobil_test_bktgt_${crypto.randomBytes(4).toString('hex')}`;
  const sourceUrl = `postgres://postgres@127.0.0.1:5432/${sourceDb}`;
  const targetUrl = `postgres://postgres@127.0.0.1:5432/${targetDb}`;

  const companyId = crypto.randomUUID();
  const testSecretCanary = `CANARY_${crypto.randomBytes(8).toString('hex')}_SECRET_PAYLOAD`;
  let tempStorageDir: string;
  let rawKey: Buffer;
  let base64Key: string;

  beforeAll(async () => {
    rawKey = crypto.randomBytes(32);
    base64Key = rawKey.toString('base64');
    process.env.BACKUP_ENCRYPTION_KEY = base64Key;

    tempStorageDir = await mkdtemp(join(tmpdir(), 'cobil-bktest-'));

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${sourceDb} WITH (FORCE)`);
    await admin.query(`DROP DATABASE IF EXISTS ${targetDb} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${sourceDb}`);
    await admin.query(`CREATE DATABASE ${targetDb}`);
    await admin.end();

    await migrate({ database: sourceDb, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: sourceDb });
    await seeder.connect();
    await seeder.query(
      `INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, $2, $3)`,
      [companyId, `CO_${Date.now()}`, `Company_${testSecretCanary}`]
    );
    await seeder.query(
      `INSERT INTO app.tax_unit (id, company_id, code, name, business_number) VALUES ($1, $2, $3, $4, $5)`,
      [crypto.randomUUID(), companyId, 'TAX01', '본사사업장', '123-45-67890']
    );
    await seeder.query(
      `INSERT INTO app.branch (id, company_id, code, name) VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), companyId, 'BR01', '강남지점']
    );
    await seeder.end();
  });

  afterAll(async () => {
    delete process.env.BACKUP_ENCRYPTION_KEY;
    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${sourceDb} WITH (FORCE)`);
    await admin.query(`DROP DATABASE IF EXISTS ${targetDb} WITH (FORCE)`);
    await admin.end();
  });

  it('1. 30일 보존 정책: KST 기준 30일 지난 백업 키만 정확히 필터링해야 한다', () => {
    // 2026-11-08 12:00:00 KST
    const now = new Date('2026-11-08T12:00:00+09:00');
    const keys = [
      'backups/2026/11/2026-11-01T12-00-00.pgdump.enc', // 7일 전 (유지)
      'backups/2026/10/2026-10-10T12-00-00.pgdump.enc', // 29일 전 (유지)
      'backups/2026/10/2026-10-09T11-59-59.pgdump.enc', // 30일 + 1초 전 (삭제 대상)
      'backups/2026/10/2026-10-01T00-00-00.pgdump.enc', // 38일 전 (삭제 대상)
    ];

    const expired = filterExpiredBackupKeys(keys, now, 30);
    expect(expired).toEqual([
      'backups/2026/10/2026-10-09T11-59-59.pgdump.enc',
      'backups/2026/10/2026-10-01T00-00-00.pgdump.enc',
    ]);
  });

  it('2. 암호화 보안 검증: 평문 표식이 유출되지 않고, 잘못된 키로는 복호화가 실패해야 한다', () => {
    const key = getEncryptionKey();
    const plain = Buffer.from(`DUMP_DATA_WITH_${testSecretCanary}_SAMPLE`);

    const encrypted = encryptBackupBuffer(plain, key);
    expect(Buffer.from(encrypted).includes(Buffer.from(testSecretCanary))).toBe(false);

    const decrypted = decryptBackupBuffer(encrypted, key);
    expect(Buffer.from(decrypted).toString('utf8')).toBe(plain.toString('utf8'));

    const wrongKey = crypto.randomBytes(32);
    expect(() => decryptBackupBuffer(encrypted, wrongKey)).toThrow();

    const tampered = Buffer.from(encrypted);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => decryptBackupBuffer(tampered, key)).toThrow();
  });

  it('3. 회사 ID 없는 플랫폼 백업: app.backup_run 행 0개 유지 및 매니페스트 JSON 생성 검증', async () => {
    delete process.env.BACKUP_RECORD_COMPANY_ID;
    delete process.env.COMPANY_ID;

    const noCompanyBackupRes = await runBackup({
      backupType: 'MANUAL',
      databaseUrl: sourceUrl,
      storageDir: tempStorageDir,
    });

    expect(noCompanyBackupRes.status).toBe('SUCCESS');
    expect(noCompanyBackupRes.companyId).toBeUndefined();
    expect(noCompanyBackupRes.objectKey).toBeDefined();

    // 1. 회사 ID가 없으므로 app.backup_run 테이블에 기록이 남지 않아야 한다 (행 0개)
    const srcClient = new Client({ ...adminConfig, database: sourceDb });
    await srcClient.connect();
    const countRes = await srcClient.query(
      `SELECT count(*)::int AS cnt FROM app.backup_run`
    );
    expect(countRes.rows[0].cnt).toBe(0);
    await srcClient.end();

    // 2. 백업 객체 옆 매니페스트 JSON(<object_key>.manifest.json) 존재 및 내용 검증
    const store = resolveStore(tempStorageDir);
    const manifestKey = `${noCompanyBackupRes.objectKey}.manifest.json`;
    const manifestBytes = await store.get(manifestKey);
    expect(manifestBytes).toBeDefined();

    const manifest = JSON.parse(Buffer.from(manifestBytes).toString('utf8'));
    expect(manifest.status).toBe('SUCCESS');
    expect(manifest.objectKey).toBe(noCompanyBackupRes.objectKey);
    expect(manifest.sizeBytes).toBe(noCompanyBackupRes.sizeBytes);
    expect(manifest.checksum).toBe(noCompanyBackupRes.checksum);
    expect(manifest.rowCount).toBeGreaterThan(0);
    expect(manifest.startedAt).toBeDefined();
    expect(manifest.completedAt).toBeDefined();
    expect(manifest.companyId).toBeNull();
  });

  it('4. 백업 및 복구 E2E: 회사 ID를 주면 그 회사로 기록되고, 복원 시 행 수와 내용이 일치해야 한다', async () => {
    const backupRes = await runBackup({
      companyId,
      backupType: 'MANUAL',
      databaseUrl: sourceUrl,
      storageDir: tempStorageDir,
    });

    expect(backupRes.status).toBe('SUCCESS');
    expect(backupRes.sizeBytes).toBeGreaterThan(0);
    expect(backupRes.checksum).toMatch(/^[a-f0-9]{64}$/);

    const srcClient = new Client({ ...adminConfig, database: sourceDb });
    await srcClient.connect();
    const backupLog = await srcClient.query(
      `SELECT * FROM app.backup_run WHERE id = $1`,
      [backupRes.runId]
    );
    expect(backupLog.rows.length).toBe(1);
    expect(backupLog.rows[0].status).toBe('SUCCESS');
    expect(backupLog.rows[0].object_key).toBe(backupRes.objectKey);
    expect(backupLog.rows[0].company_id).toBe(companyId);
    await srcClient.end();

    let tgtCompany: Awaited<ReturnType<Client['query']>> | undefined;
    const actualRestore = pgCommand.runPgRestore;
    const restored = vi.spyOn(pgCommand, 'runPgRestore').mockImplementation(async (dump, options) => {
      await actualRestore(dump, options);
      const reader = new Client({ connectionString: options.targetDatabaseUrl });
      await reader.connect();
      try { tgtCompany = await reader.query('SELECT * FROM app.company WHERE id = $1', [companyId]); }
      finally { await reader.end(); }
    });
    const drillRes = await runRestoreDrill({
      companyId,
      backupRunId: backupRes.runId,
      objectKey: backupRes.objectKey,
      targetDatabaseUrl: targetUrl,
      sourceDatabaseUrl: sourceUrl,
      storageDir: tempStorageDir,
    });
    restored.mockRestore();

    expect(drillRes.status, JSON.stringify(drillRes.verificationReport)).toBe('SUCCESS');
    expect(drillRes.verificationReport.allMatched).toBe(true);

    // Inspected the actual disposable DB before cleanup; audit survives in the source DB.
    expect(tgtCompany).toBeDefined();
    expect(tgtCompany!.rows.length).toBe(1);
    expect(tgtCompany!.rows[0].legal_name).toContain(testSecretCanary);
    const tgtClient = new Client({ ...adminConfig, database: sourceDb });
    await tgtClient.connect();

    const drillLog = await tgtClient.query(
      `SELECT * FROM app.restore_drill WHERE id = $1`,
      [drillRes.drillId]
    );
    expect(drillLog.rows.length).toBe(1);
    expect(drillLog.rows[0].status).toBe('SUCCESS');
    expect(drillLog.rows[0].company_id).toBe(companyId);
    expect((await tgtClient.query('SELECT 1 FROM pg_database WHERE datname = $1',
      [drillRes.targetEnvironment])).rows.length).toBe(0);
    await tgtClient.end();
  });
});
