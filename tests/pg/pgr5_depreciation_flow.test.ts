import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import {
  insertFixedAsset,
  signTestJwt,
  makePostReq,
} from './fixtures/pgr5_depreciation_seed';
import { POST as runDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/run/route';

describe('PGR5-DEP: 감가상각 엔진 정상 흐름, 패리티 및 멱등성', () => {
  const testDbName = `cobil_pgtest_depreciation_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let adminClient: Client;
  let seed: SeedData;
  let tokenA: string;

  beforeAll(async () => {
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
      } catch (err: unknown) {
        if (--retries === 0) throw err;
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: testDbName });
    tokenA = await signTestJwt(seed.userAId, privateKey);
  });

  afterAll(async () => {
    await closePool();
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('정상 흐름: 정액법 자산 실행 시 parity 값(100,000원)과 일치', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      branchId: seed.branchAId,
      taxUnitId: seed.taxUnitAId,
      assetNo: `FA-PARITY-${Date.now()}`,
      name: '정액법 테스트 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(1200000),
      lifeMonths: 12,
      residual: BigInt(0),
      method: 'STRAIGHT_LINE',
    });

    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total_schedules).toBe(12);
    expect(body.written_rows).toBe(12);

    const rowsRes = await adminClient.query(
      `SELECT to_char(posting_date, 'YYYY-MM-DD') AS posting_date, amount_krw, book_value_after_krw
       FROM app.depreciation_schedule
       WHERE fixed_asset_id = $1 AND company_id = $2
       ORDER BY posting_date ASC`,
      [assetId, seed.companyAId]
    );
    expect(rowsRes.rows).toHaveLength(12);
    expect(rowsRes.rows[0].posting_date).toBe('2026-01-31');
    expect(rowsRes.rows[0].amount_krw).toBe('100000');
    expect(rowsRes.rows[11].posting_date).toBe('2026-12-31');
    expect(rowsRes.rows[11].amount_krw).toBe('100000');
    expect(rowsRes.rows[11].book_value_after_krw).toBe('0');
  });

  it('정상 흐름: 정률법 자산 실행 시 parity 3, 4번 값과 일치', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      branchId: seed.branchAId,
      taxUnitId: seed.taxUnitAId,
      assetNo: `FA-DECL-${Date.now()}`,
      name: '정률법 테스트 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(10000000),
      lifeMonths: 60,
      residual: BigInt(1000),
      method: 'DECLINING_BALANCE',
    });

    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total_schedules).toBe(60);
    expect(body.schedules[0].amount_krw).toBe('375833');
    expect(body.schedules[11].amount_krw).toBe('375837');
  });

  it('같은 멱등키 재요청 시 결과 1벌 유지', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      branchId: seed.branchAId,
      taxUnitId: seed.taxUnitAId,
      assetNo: `FA-IDEM-${Date.now()}`,
      name: '멱등성 테스트 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(600000),
      lifeMonths: 6,
      residual: BigInt(0),
    });

    const idemKey = `idem-key-${crypto.randomUUID()}`;
    const req1 = makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId, idemKey);
    const req2 = makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId, idemKey);

    const res1 = await runDepreciationRoute(req1);
    const res2 = await runDepreciationRoute(req2);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const countRes = await adminClient.query(
      `SELECT count(*)::int AS cnt FROM app.depreciation_schedule WHERE fixed_asset_id = $1`,
      [assetId]
    );
    expect(countRes.rows[0].cnt).toBe(6);
  });
});
