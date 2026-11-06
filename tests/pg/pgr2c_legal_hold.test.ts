import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postLegalHold } from '../../src/app/api/v2/legal-holds/route';
import { POST as releaseLegalHold } from '../../src/app/api/v2/legal-holds/[id]/release/route';

describe('PGR2C Item 8: 법적보존 (legal_hold) API 검증', () => {
  const testDbName = `cobil_pgtest_lh_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let privateKey: jose.KeyLike;
  let seed: SeedData;
  let tokenA: string;
  let tokenNoPerm: string;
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

    tokenA = await new jose.SignJWT({ email: `${seed.userAId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userAId)
      .setAudience('authenticated')
      .setIssuer('supabase-test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    tokenNoPerm = await new jose.SignJWT({ email: `${seed.userNoPermId}@example.com` })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(seed.userNoPermId)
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

  function makeReq(url: string, body: any, token = tokenA, idemKey = `idem-lh-${crypto.randomUUID()}`) {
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

  it('권한 없는 사용자 요청 시 403 FORBIDDEN', async () => {
    const res = await postLegalHold(
      makeReq('http://localhost/api/v2/legal-holds', {
        resource_type: 'file_object',
        data_class: 'journal_voucher',
        reason: '세무조사 대응',
      }, tokenNoPerm)
    );
    expect(res.status).toBe(403);
  });

  it('resource_id와 data_class 모두 없으면 400 에러', async () => {
    const res = await postLegalHold(
      makeReq('http://localhost/api/v2/legal-holds', {
        resource_type: 'file_object',
        reason: '대상 누락',
      })
    );
    expect(res.status).toBe(400);
  });

  it('법적보존 생성 성공 -> 201, hold_no ^LH-\\d{4}-\\d{8}$ 확인', async () => {
    const targetFileId = crypto.randomUUID();
    const res = await postLegalHold(
      makeReq('http://localhost/api/v2/legal-holds', {
        resource_type: 'file_object',
        resource_id: targetFileId,
        reason: '소송 대응 증거 보전',
      })
    );

    expect(res.status).toBe(201);
    const data = await res.json();
    const hold = data.legal_hold;
    expect(hold.status).toBe('ACTIVE');
    expect(hold.hold_no).toMatch(/^LH-\d{4}-\d{8}$/);
    expect(hold.resource_id).toBe(targetFileId);

    // 해제 테스트
    const relRes = await releaseLegalHold(
      makeReq(`http://localhost/api/v2/legal-holds/${hold.id}/release`, {}),
      { params: Promise.resolve({ id: hold.id }) }
    );
    expect(relRes.status).toBe(200);
    const relData = await relRes.json();
    expect(relData.legal_hold.status).toBe('RELEASED');
    expect(relData.legal_hold.released_at).not.toBeNull();

    // 이미 해제된 상태에서 재해제 시도 -> 409 CONFLICT
    const dupRes = await releaseLegalHold(
      makeReq(`http://localhost/api/v2/legal-holds/${hold.id}/release`, {}),
      { params: Promise.resolve({ id: hold.id }) }
    );
    expect(dupRes.status).toBe(409);
  });
});
