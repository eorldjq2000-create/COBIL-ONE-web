import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postDestructionJob } from '../../src/app/api/v2/destruction-jobs/route';
import { POST as approveDestructionJob } from '../../src/app/api/v2/destruction-jobs/[id]/approve/route';
import { POST as executeDestructionJob } from '../../src/app/api/v2/destruction-jobs/[id]/execute/route';

describe('PGR2C Item 10: 파기 실행 정상 흐름 및 병렬 실행 경쟁 차단', () => {
  const testDbName = `cobil_pgtest_destflow_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;
  let tokenApprover: string;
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

    const approverUserId = crypto.randomUUID();
    const approverMemberId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '승인자')`,
      [approverMemberId, seed.companyAId, approverUserId]
    );
    await adminClient.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyAId, approverMemberId]
    );
    await adminClient.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, '*', '*', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, approverMemberId]
    );

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    tokenApprover = await new jose.SignJWT({ email: `${approverUserId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(approverUserId)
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

  function makePostReq(url: string, body: any, token = tokenA, idemKey = `idem-flow-${crypto.randomUUID()}`) {
    return new Request(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': seed.companyAId,
        'idempotency-key': idemKey,
      },
      body: JSON.stringify(body),
    });
  }

  it('정상 흐름: 생성 -> 승인 -> 실행 -> file_object PURGED 및 DC 인증서 발행', async () => {
    const fileId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES ($1, $2, 'bkt', 'key-norm-1', 'file1', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', '2019-01-01')`,
      [fileId, seed.companyAId]
    );

    const postRes = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    expect(postRes.status).toBe(201);
    const jobId = (await postRes.json()).destruction_job.id;

    const appRes = await approveDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/approve`, {}, tokenApprover),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(appRes.status).toBe(200);

    const execRes = await executeDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/execute`, {}),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(execRes.status).toBe(200);
    const execData = await execRes.json();
    expect(execData.destruction_job.status).toBe('COMPLETED');
    expect(execData.certificate.certificate_no).toMatch(/^DC-\d{4}-\d{8}$/);
    expect(execData.certificate.summary.destroyed).toBe(1);
    expect(execData.certificate.summary.blocked).toBe(0);

    const fileRes = await adminClient.query(`SELECT status FROM app.file_object WHERE id = $1`, [fileId]);
    expect(fileRes.rows[0].status).toBe('PURGED');
  });

  it('병렬 execute 2건 호출 시 하나 200, 다른 하나 409 및 인증서 1장 발행', async () => {
    const fileId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES ($1, $2, 'bkt', 'key-par', 'fpar', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', '2019-01-01')`,
      [fileId, seed.companyAId]
    );

    const postRes = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    const jobId = (await postRes.json()).destruction_job.id;

    await approveDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/approve`, {}, tokenApprover),
      { params: Promise.resolve({ id: jobId }) }
    );

    const [res1, res2] = await Promise.all([
      executeDestructionJob(
        makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/execute`, {}, tokenA, 'idem-par-1'),
        { params: Promise.resolve({ id: jobId }) }
      ),
      executeDestructionJob(
        makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/execute`, {}, tokenA, 'idem-par-2'),
        { params: Promise.resolve({ id: jobId }) }
      ),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const certCount = await adminClient.query(
      `SELECT count(*) FROM app.destruction_certificate WHERE destruction_job_id = $1`,
      [jobId]
    );
    expect(Number(certCount.rows[0].count)).toBe(1);
  });
});
