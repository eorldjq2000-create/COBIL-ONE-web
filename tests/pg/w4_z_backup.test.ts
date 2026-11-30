import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runBackup } from '../../src/server/backup/backupService';
import { runRestoreDrill } from '../../src/server/backup/restoreService';
import { resolveStore } from '../../src/server/backup/storeHelper';
import * as pgCommand from '../../src/server/backup/pgCommand';
import { GET as getBackupsRoute } from '../../src/app/api/v2/operations/backups/route';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';

describe('W4 Z-S: 백업 및 복구 안전성·무결성 테스트 (w4_z_backup)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let storageDir: string;
  let encryptionKey: string;
  let sourceDb: string;
  let targetDb: string;
  let sourceUrl: string;
  let targetUrl: string;
  let backupResult: Awaited<ReturnType<typeof runBackup>>;

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'cobil-w4-backup-'));
    encryptionKey = crypto.randomBytes(32).toString('base64');

    env = await initTestDb('w4_z_bkp');
    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal2' });

    sourceDb = env.testDbName;
    targetDb = `cobil_tgt_w4_${crypto.randomBytes(4).toString('hex')}`;
    sourceUrl = `postgres://postgres@127.0.0.1:5432/${sourceDb}`;
    targetUrl = `postgres://postgres@127.0.0.1:5432/${targetDb}`;

    client = new Client({ ...adminConfig, database: 'postgres' });
    await client.connect();
    await client.query(`DROP DATABASE IF EXISTS ${targetDb} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${targetDb}`);

    // 백업 1회 실행
    backupResult = await runBackup({
      companyId: env.seed.companyAId,
      operatorAuthorized: true,
      databaseUrl: sourceUrl,
      storageDir,
      encryptionKey,
      metadata: { env: 'test' },
    });
  });

  afterAll(async () => {
    if (client) {
      await client.query(`DROP DATABASE IF EXISTS ${targetDb} WITH (FORCE)`);
      await client.end();
    }
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 원본/운영 DB 대상 복구 거부: targetUrl이 sourceUrl과 동일한 경우 실행 차단', async () => {
    const restoreMock = vi.spyOn(pgCommand, 'runPgRestore').mockResolvedValue(undefined);
    try {
      await expect(
        runRestoreDrill({
          companyId: env.seed.companyAId,
          backupRunId: backupResult.runId,
          objectKey: backupResult.objectKey,
          targetDatabaseUrl: sourceUrl, // 원본 DB를 복구 대상으로 지정
          sourceDatabaseUrl: sourceUrl,
          storageDir,
          encryptionKey,
        })
      ).rejects.toThrow(/same|source|identity/i);

      expect(restoreMock).not.toHaveBeenCalled();
    } finally {
      restoreMock.mockRestore();
    }
  });

  it('2. 잘못된 복호화 키 입력 시 복구 거부 (AES-GCM 인증 태그 불일치)', async () => {
    const wrongKey = crypto.randomBytes(32).toString('base64');
    const res = await runRestoreDrill({
      companyId: env.seed.companyAId,
      backupRunId: backupResult.runId,
      objectKey: backupResult.objectKey,
      targetDatabaseUrl: targetUrl,
      sourceDatabaseUrl: sourceUrl,
      storageDir,
      encryptionKey: wrongKey,
    });

    expect(res.status).toBe('FAILED');
    expect(res.verificationReport.allMatched).toBe(false);
  });

  it('3. 불완전/위변조된 manifest 감지 시 복구 거부', async () => {
    const store = resolveStore(storageDir);
    const manifestKey = `${backupResult.objectKey}.manifest.json`;
    const origManifest = await store.get(manifestKey);
    const parsed = JSON.parse(origManifest.toString('utf8'));

    // checksum 위변조
    parsed.checksum = '0000000000000000000000000000000000000000000000000000000000000000';
    await store.put(manifestKey, Buffer.from(JSON.stringify(parsed)), 'application/json');

    try {
      const res = await runRestoreDrill({
        companyId: env.seed.companyAId,
        backupRunId: backupResult.runId,
        objectKey: backupResult.objectKey,
        targetDatabaseUrl: targetUrl,
        sourceDatabaseUrl: sourceUrl,
        storageDir,
        encryptionKey,
      });

      expect(res.status).toBe('FAILED');
      expect(res.verificationReport.allMatched).toBe(false);
    } finally {
      // 복원
      await store.put(manifestKey, origManifest, 'application/json');
    }
  });

  it('4. 백업 목록 API: 비밀 접속문자열/덤프/키 노출 없이 안전한 메타데이터만 반환', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/backups',
      token: tokenA,
      companyId: env.seed.companyAId,
    });

    const res = await getBackupsRoute(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(Array.isArray(data.backups)).toBe(true);
    expect(data.backups.length).toBeGreaterThan(0);

    const latest = data.backups[0];
    expect(latest.id).toBeDefined();
    expect(latest.status).toBe('SUCCESS');
    expect(latest.object_key).toBeDefined();

    // 비밀값 및 평문 누출 여부 전수 검사
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain(encryptionKey);
    expect(serialized).not.toContain('postgres://');
    expect(serialized).not.toContain('password');
  });
});
