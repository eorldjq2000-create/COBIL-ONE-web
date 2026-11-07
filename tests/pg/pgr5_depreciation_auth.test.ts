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
  makeGetReq,
} from './fixtures/pgr5_depreciation_seed';
import { POST as runDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/run/route';
import { GET as getDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/route';
import { GET as getAssetDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/[assetId]/route';

describe('PGR5-DEP: 권한 검증 및 테넌트 격리', () => {
  const testDbName = `cobil_pgtest_deprauth_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let adminClient: Client;
  let seed: SeedData;
  let tokenA: string;
  let tokenNoPerm: string;
  let tokenB: string;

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
    tokenNoPerm = await signTestJwt(seed.userNoPermId, privateKey);
    tokenB = await signTestJwt(seed.userBId, privateKey);
  });

  afterAll(async () => {
    await closePool();
    if (adminClient) await adminClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('권한 없는 멤버는 403 반환 및 쓰기 0건', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      branchId: seed.branchAId,
      taxUnitId: seed.taxUnitAId,
      assetNo: `FA-NOPERM-${Date.now()}`,
      name: '권한 없음 테스트 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(1200000),
      lifeMonths: 12,
    });

    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenNoPerm, seed.companyAId)
    );
    expect(res.status).toBe(403);

    const countRes = await adminClient.query(
      `SELECT count(*)::int AS cnt FROM app.depreciation_schedule WHERE fixed_asset_id = $1`,
      [assetId]
    );
    expect(countRes.rows[0].cnt).toBe(0);
  });

  it('다른 회사 데이터와 격리 검증 및 GET 조회 격리', async () => {
    const assetBId = await insertFixedAsset(adminClient, {
      companyId: seed.companyBId,
      assetNo: `FA-COMPB-${Date.now()}`,
      name: '회사B 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(500000),
      lifeMonths: 5,
    });

    const resOther = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetBId }, tokenA, seed.companyAId)
    );
    expect(resOther.status).toBe(404);

    const resB = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetBId }, tokenB, seed.companyBId)
    );
    expect(resB.status).toBe(200);

    const listA = await getDepreciationRoute(
      makeGetReq(`http://localhost/api/v2/engines/depreciation?fixed_asset_id=${assetBId}`, tokenA, seed.companyAId)
    );
    const bodyA = await listA.json();
    expect(bodyA.schedules).toHaveLength(0);

    const byIdA = await getAssetDepreciationRoute(
      makeGetReq(`http://localhost/api/v2/engines/depreciation/${assetBId}`, tokenA, seed.companyAId),
      { params: Promise.resolve({ assetId: assetBId }) }
    );
    expect(byIdA.status).toBe(404);
  });
});
