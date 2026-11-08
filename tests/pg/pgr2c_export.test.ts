import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postExport } from '../../src/app/api/v2/exports/route';
import { GET as downloadExport } from '../../src/app/api/v2/exports/[id]/download/route';

describe('PGR2C Item 9: 데이터 반출(export) API 및 테넌트 격리/만료 검증', () => {
  const testDbName = `cobil_pgtest_exp_${crypto.randomBytes(4).toString('hex')}`;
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

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com`, aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    // 회사 B에 아이템 1건 추가 등록
    await adminClient.query(
      `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, status)
       VALUES ($1, $2, 'SKU_B_1', '회사B품목', $3, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyBId, seed.uomId]
    );
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  function makePostReq(url: string, body: any, idemKey = `idem-exp-${crypto.randomUUID()}`) {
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

  function makeGetReq(url: string) {
    return new Request(url, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'x-company-id': seed.companyAId,
      },
    });
  }

  it('반출 요청 생성(201) 및 다운로드 시 타 회사 데이터 배제 확인', async () => {
    const postRes = await postExport(
      makePostReq('http://localhost/api/v2/exports', {
        scope: {
          tables: ['item', 'party'],
        },
      })
    );
    expect(postRes.status).toBe(201);
    const postData = await postRes.json();
    const jobId = postData.export_job.id;
    expect(postData.export_job.status).toBe('REQUESTED');

    // 다운로드
    const dlRes = await downloadExport(
      makeGetReq(`http://localhost/api/v2/exports/${jobId}/download`),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(dlRes.status).toBe(200);
    const dlData = await dlRes.json();
    expect(Array.isArray(dlData.item)).toBe(true);
    expect(Array.isArray(dlData.party)).toBe(true);

    // 타 회사(Company B) 데이터가 전혀 포함되지 않음을 검증
    for (const item of dlData.item) {
      expect(item.company_id).toBe(seed.companyAId);
      expect(item.company_id).not.toBe(seed.companyBId);
    }
    for (const party of dlData.party) {
      expect(party.company_id).toBe(seed.companyAId);
      expect(party.company_id).not.toBe(seed.companyBId);
    }

    // DB 상태 확인: DOWNLOADED, expires_at 설정
    const dbJob = await adminClient.query(
      `SELECT status, downloaded_at, expires_at FROM app.data_export_job WHERE id = $1`,
      [jobId]
    );
    expect(dbJob.rows[0].status).toBe('DOWNLOADED');
    expect(dbJob.rows[0].downloaded_at).not.toBeNull();
    expect(dbJob.rows[0].expires_at).not.toBeNull();

    // 7일 내 재다운로드 가능 확인
    const reDlRes = await downloadExport(
      makeGetReq(`http://localhost/api/v2/exports/${jobId}/download`),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(reDlRes.status).toBe(200);

    // 만료 시 410 반환 확인
    await adminClient.query(
      `UPDATE app.data_export_job SET expires_at = clock_timestamp() - interval '1 hour' WHERE id = $1`,
      [jobId]
    );
    const expRes = await downloadExport(
      makeGetReq(`http://localhost/api/v2/exports/${jobId}/download`),
      { params: Promise.resolve({ id: jobId }) }
    );
    expect(expRes.status).toBe(410);
  });
});
