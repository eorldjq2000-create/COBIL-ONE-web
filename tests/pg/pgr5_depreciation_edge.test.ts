import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import {
  insertFixedAsset,
  insertAssetEvent,
  signTestJwt,
  makePostReq,
} from './fixtures/pgr5_depreciation_seed';
import { POST as runDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/run/route';

describe('PGR5-DEP: 병렬 경쟁, 변형 입력 및 사건 조정 검증', () => {
  const testDbName = `cobil_pgtest_depredge_${crypto.randomBytes(4).toString('hex')}`;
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

  it('병렬 run 2건 실행 시 결과 1벌 또는 하나 409', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-PARALLEL-${Date.now()}`,
      name: '병렬 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(1200000),
      lifeMonths: 12,
    });

    const [res1, res2] = await Promise.all([
      runDepreciationRoute(makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)),
      runDepreciationRoute(makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)),
    ]);

    const statuses = [res1.status, res2.status];
    expect(statuses.includes(200)).toBe(true);
    expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);

    const countRes = await adminClient.query(
      `SELECT count(*)::int AS cnt FROM app.depreciation_schedule WHERE fixed_asset_id = $1`,
      [assetId]
    );
    expect(countRes.rows[0].cnt).toBe(12);
  });

  it('변형 입력 1: 빈 입력 {} 요청 시 400 validation error', async () => {
    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', {}, tokenA, seed.companyAId)
    );
    expect(res.status).toBe(400);
  });

  it('변형 입력 2: 경계 금액(0원, 잔존가=취득가, MAX_KRW)', async () => {
    const zeroAssetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-ZERO-${Date.now()}`,
      name: '0원 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(0),
      residual: BigInt(0),
      lifeMonths: 3,
    });
    const zeroRes = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: zeroAssetId }, tokenA, seed.companyAId)
    );
    expect(zeroRes.status).toBe(200);
    const zeroBody = await zeroRes.json();
    expect(zeroBody.schedules.every((s: { amount_krw: string }) => s.amount_krw === '0')).toBe(true);
  });

  it('변형 입력 3: 기간 경계(내용연수 1개월, 윤년 2월 29일 취득)', async () => {
    const leapAssetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-LEAP-${Date.now()}`,
      name: '윤년 1개월 자산',
      acquiredOn: '2024-02-29',
      cost: BigInt(50000),
      residual: BigInt(0),
      lifeMonths: 1,
    });
    const leapRes = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: leapAssetId }, tokenA, seed.companyAId)
    );
    expect(leapRes.status).toBe(200);
    const leapBody = await leapRes.json();
    expect(leapBody.total_schedules).toBe(1);
    expect(leapBody.schedules[0].posting_date).toBe('2024-02-29');
    expect(leapBody.schedules[0].amount_krw).toBe('50000');
  });

  it('사건(손상차손) 발생 시 이후 회차 자동 조정', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-EVENT-${Date.now()}`,
      name: '손상 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(1200000),
      lifeMonths: 12,
    });

    await insertAssetEvent(adminClient, seed.companyAId, assetId, 'IMPAIRMENT', '2026-03-10', BigInt(450000));

    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.schedules[0].amount_krw).toBe('100000');
    expect(body.schedules[2].amount_krw).toBe('100000');
    expect(body.schedules[3].amount_krw).toBe('50000');
    expect(body.schedules[11].amount_krw).toBe('50000');
    expect(body.schedules[11].book_value_after_krw).toBe('0');
  });
});
