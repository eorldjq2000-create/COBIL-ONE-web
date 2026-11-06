import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postDestructionJob } from '../../src/app/api/v2/destruction-jobs/route';
import { POST as approveDestructionJob } from '../../src/app/api/v2/destruction-jobs/[id]/approve/route';

describe('PGR2C Item 10: 파기 승인 자격(동일인 차단·요청자 검증)', () => {
  const testDbName = `cobil_pgtest_destapp_${crypto.randomBytes(4).toString('hex')}`;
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

  function makePostReq(url: string, body: any, token = tokenA, idemKey = `idem-appr-${crypto.randomUUID()}`) {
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

  it('요청자와 동일인 승인 시도 -> 403 SAME_PERSON', async () => {
    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    const jobId = (await res.json()).destruction_job.id;

    const sameRes = await approveDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/approve`, {}, tokenA),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(sameRes.status).toBe(403);
    expect((await sameRes.json()).error.code).toBe('SAME_PERSON');
  });

  it('created_by null 작업 승인 시도 -> 409 REQUESTER_UNKNOWN', async () => {
    const noCreatorJobId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.destruction_job (id, company_id, job_no, cutoff_at, status, created_by)
       VALUES ($1, $2, 'DC-2026-99999999', '2020-01-01', 'REQUESTED', null)`,
      [noCreatorJobId, seed.companyAId]
    );

    const noCreatorRes = await approveDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${noCreatorJobId}/approve`, {}, tokenApprover),
      { params: Promise.resolve({ id: noCreatorJobId }) }
    );
    expect(noCreatorRes.status).toBe(409);
    expect((await noCreatorRes.json()).error.code).toBe('REQUESTER_UNKNOWN');
  });

  it('다른 사람 승인 성공 -> 200 APPROVED', async () => {
    const res = await postDestructionJob(
      makePostReq('http://localhost/api/v2/destruction-jobs', {
        data_class: 'commercial_ledger',
        cutoff_at: '2020-01-01T00:00:00Z',
      })
    );
    const jobId = (await res.json()).destruction_job.id;

    const approverRes = await approveDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/approve`, {}, tokenApprover),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(approverRes.status).toBe(200);
    expect((await approverRes.json()).destruction_job.status).toBe('APPROVED');
  });
});
