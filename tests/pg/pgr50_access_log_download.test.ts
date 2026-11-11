import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postExport } from '../../src/app/api/v2/exports/route';
import { GET as downloadExport } from '../../src/app/api/v2/exports/[id]/download/route';
import { POST as postCompanyExport } from '../../src/app/api/v2/exports/company/route';
import { GET as downloadCompanyExport } from '../../src/app/api/v2/exports/company/[id]/download/route';

describe('PGR50-ALOG: 반출 다운로드 접속기록(app.access_log DOWNLOAD) 검증', () => {
  const testDbName = `cobil_pgtest_pgr50_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const tempStorageDir = path.join(os.tmpdir(), `cobil_storage_pgr50_${crypto.randomBytes(4).toString('hex')}`);

  let seed: SeedData;
  let tokenA: string;
  let adminClient: Client;
  let sharedJobId: string;

  beforeAll(async () => {
    process.env.OBJECT_STORE = 'local';
    process.env.OBJECT_STORE_DIR = tempStorageDir;
    await fs.mkdir(tempStorageDir, { recursive: true });

    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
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
        if (--retries === 0) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);
    setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: testDbName });

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com`, aal: 'aal2' })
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
    await fs.rm(tempStorageDir, { recursive: true, force: true }).catch(() => {});
  });

  const makePostReq = (url: string, body: any) => new Request(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokenA}`, 'x-company-id': seed.companyAId, 'idempotency-key': `idem-pgr50-${crypto.randomUUID()}` },
    body: JSON.stringify(body),
  });

  const makeGetReq = (url: string) => new Request(url, {
    method: 'GET',
    headers: { authorization: `Bearer ${tokenA}`, 'x-company-id': seed.companyAId },
  });

  it('반출 다운로드 1회는 DOWNLOAD 접속기록 1행을 남긴다', async () => {
    const postRes = await postExport(makePostReq('http://localhost/api/v2/exports', { scope: { tables: ['item'] } }));
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    sharedJobId = postData.export_job.id;

    const dlRes = await downloadExport(makeGetReq(`http://localhost/api/v2/exports/${sharedJobId}/download`), { params: Promise.resolve({ id: sharedJobId }) });
    expect(dlRes.status).toBe(200);

    const countRes = await adminClient.query(`SELECT count(*)::int AS count FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'data_export' AND resource_id = $1`, [sharedJobId]);
    expect(countRes.rows[0].count).toBe(1);

    const logRes = await adminClient.query(`SELECT actor_id FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'data_export' AND resource_id = $1`, [sharedJobId]);
    expect(logRes.rows[0].actor_id).not.toBeNull();
  });

  it('같은 반출을 두 번 내려받으면 DOWNLOAD 2행', async () => {
    const dlRes = await downloadExport(makeGetReq(`http://localhost/api/v2/exports/${sharedJobId}/download`), { params: Promise.resolve({ id: sharedJobId }) });
    expect(dlRes.status).toBe(200);

    const countRes = await adminClient.query(`SELECT count(*)::int AS count FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'data_export' AND resource_id = $1`, [sharedJobId]);
    expect(countRes.rows[0].count).toBe(2);
  });

  it('없는 작업 다운로드(404)는 DOWNLOAD 행을 남기지 않는다', async () => {
    const fakeId = crypto.randomUUID();
    const dlRes = await downloadExport(makeGetReq(`http://localhost/api/v2/exports/${fakeId}/download`), { params: Promise.resolve({ id: fakeId }) });
    expect(dlRes.status).toBe(404);

    const countRes = await adminClient.query(`SELECT count(*)::int AS count FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'data_export' AND resource_id = $1`, [fakeId]);
    expect(countRes.rows[0].count).toBe(0);
  });

  it('만료된 작업 다운로드(410)는 DOWNLOAD 행을 남기지 않는다', async () => {
    const postRes = await postExport(makePostReq('http://localhost/api/v2/exports', { scope: { tables: ['item'] } }));
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    const expiredJobId = postData.export_job.id;

    await adminClient.query(`UPDATE app.data_export_job SET expires_at = clock_timestamp() - interval '1 hour' WHERE id = $1`, [expiredJobId]);
    const dlRes = await downloadExport(makeGetReq(`http://localhost/api/v2/exports/${expiredJobId}/download`), { params: Promise.resolve({ id: expiredJobId }) });
    expect(dlRes.status).toBe(410);

    const countRes = await adminClient.query(`SELECT count(*)::int AS count FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'data_export' AND resource_id = $1`, [expiredJobId]);
    expect(countRes.rows[0].count).toBe(0);
  });

  it('회사 반출 다운로드도 DOWNLOAD 1행을 남긴다', async () => {
    const postRes = await postCompanyExport(makePostReq('http://localhost/api/v2/exports/company', { tables: ['item'] }));
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    const companyJobId = postData.export_job.id;

    const dlRes = await downloadCompanyExport(makeGetReq(`http://localhost/api/v2/exports/company/${companyJobId}/download`), { params: Promise.resolve({ id: companyJobId }) });
    expect(dlRes.status).toBe(200);

    const countRes = await adminClient.query(`SELECT count(*)::int AS count FROM app.access_log WHERE access_type = 'DOWNLOAD' AND resource_type = 'company_export' AND resource_id = $1`, [companyJobId]);
    expect(countRes.rows[0].count).toBe(1);
  });

  it('record_access 는 READ·LIST·DOWNLOAD 밖의 값을 여전히 거부한다', async () => {
    let err: any;
    try {
      await adminClient.query('BEGIN');
      await adminClient.query('SELECT app.begin_request($1::uuid, $2::uuid, null)', [seed.userAId, seed.companyAId]);
      await adminClient.query("SELECT app.record_access('FOO', 'x', null)");
    } catch (e: any) {
      err = e;
    } finally {
      await adminClient.query('ROLLBACK').catch(() => {});
    }
    expect(err).toBeDefined();
    expect(err.code).toBe('22023');
  });
});
