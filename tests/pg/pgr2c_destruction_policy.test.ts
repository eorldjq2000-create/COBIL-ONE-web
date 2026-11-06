import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postDestructionJob } from '../../src/app/api/v2/destruction-jobs/route';

describe('PGR2C Item 10: 파기 정책 검증 및 대상 파일 필터링', () => {
  const testDbName = `cobil_pgtest_destpol_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;
  let adminClient: Client;

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    let retries = 3;
    while (retries > 0) {
      try {
        await migrate({ database: testDbName, pgConfig: adminConfig });
        break;
      } catch (err: any) {
        retries--;
        if (retries === 0) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    setPool({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });

    await adminClient.query(`SELECT app.seed_retention_defaults($1)`, [seed.companyAId]);

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  function makePostReq(url: string, body: any, idemKey = `idem-pol-${crypto.randomUUID()}`) {
    return new Request(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'x-company-id': seed.companyAId,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify(body),
    });
  }

  it('미래 cutoff_at 요청 시 400 CUTOFF_IN_FUTURE', async () => {
    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2099-01-01T00:00:00Z',
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error.code).toBe('CUTOFF_IN_FUTURE');
  });

  it('유효 정책이 없는 data_class 요청 시 400 POLICY_NOT_FOUND', async () => {
    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'non_existent_policy',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error.code).toBe('POLICY_NOT_FOUND');
  });

  it('전문가 확인 필요 정책(journal_voucher) 요청 시 작업 BLOCKED 및 item 0개', async () => {
    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'journal_voucher',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.destruction_job.status).toBe('BLOCKED');

    const items = await adminClient.query(
      `SELECT count(*) FROM app.destruction_item WHERE destruction_job_id = $1`,
      [data.destruction_job.id]
    );
    expect(Number(items.rows[0].count)).toBe(0);
  });

  it('retention_until 미래 또는 null 파일은 파기 대상(item) 0건', async () => {
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES ($1, $2, 'bkt', 'key-null', 'file1', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', null)`,
      [crypto.randomUUID(), seed.companyAId]
    );
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES ($1, $2, 'bkt', 'key-future', 'file2', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', '2099-01-01')`,
      [crypto.randomUUID(), seed.companyAId]
    );

    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.destruction_job.status).toBe('REQUESTED');

    const items = await adminClient.query(
      `SELECT count(*) FROM app.destruction_item WHERE destruction_job_id = $1`,
      [data.destruction_job.id]
    );
    expect(Number(items.rows[0].count)).toBe(0);
  });
});
