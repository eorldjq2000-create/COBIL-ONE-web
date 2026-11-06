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
import { POST as postLegalHold } from '../../src/app/api/v2/legal-holds/route';

describe('PGR2C Item 10: 법적보존(ACTIVE legal_hold) 경합 직렬화 및 BLOCKED 보존', () => {
  const testDbName = `cobil_pgtest_desthold_${crypto.randomBytes(4).toString('hex')}`;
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

  function makePostReq(url: string, body: any, token = tokenA, idemKey = `idem-hold-${crypto.randomUUID()}`) {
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

  it('기존 ACTIVE legal_hold 및 승인-실행 사이 신규 hold 파일은 BLOCKED 처리', async () => {
    const filePreHold = crypto.randomUUID();
    const fileMidHold = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status, data_class, retention_until)
       VALUES ($1, $2, 'bkt', 'key-pre', 'f1', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', '2019-01-01'),
              ($3, $2, 'bkt', 'key-mid', 'f2', 'text/plain', 10, 'AVAILABLE', 'commercial_ledger', '2019-01-01')`,
      [filePreHold, seed.companyAId, fileMidHold]
    );

    // 1. 사전 법적보존 생성
    await postLegalHold(
      makePostReq('http://localhost/api/v2/legal-holds', {
        resource_type: 'file_object',
        resource_id: filePreHold,
        reason: '사전 보존',
      })
    );

    // 2. 파기 요청 생성 및 승인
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

    // 3. 승인과 실행 사이에 fileMidHold에 법적보존 추가
    await postLegalHold(
      makePostReq('http://localhost/api/v2/legal-holds', {
        resource_type: 'file_object',
        resource_id: fileMidHold,
        reason: '사후 보존',
      })
    );

    // 4. 실행
    const execRes = await executeDestructionJob(
      makePostReq(`http://localhost/api/v2/destruction-jobs/${jobId}/execute`, {}),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(execRes.status).toBe(200);
    const execData = await execRes.json();
    expect(execData.certificate.summary.blocked).toBe(2);
    expect(execData.certificate.summary.destroyed).toBe(0);

    // 5. 파일들이 PURGED 되지 않고 AVAILABLE 유지되었는지 확인
    const files = await adminClient.query(
      `SELECT id, status FROM app.file_object WHERE id IN ($1, $2)`,
      [filePreHold, fileMidHold]
    );
    for (const f of files.rows) {
      expect(f.status).toBe('AVAILABLE');
    }
  });
});
