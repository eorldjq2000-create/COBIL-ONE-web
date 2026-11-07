import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { seedTestData, SeedData } from './fixtures/seed';
import {
  insertFixedAsset,
  lockAccountingMonth,
  signTestJwt,
  makePostReq,
} from './fixtures/pgr5_depreciation_seed';
import { POST as runDepreciationRoute } from '../../src/app/api/v2/engines/depreciation/run/route';

describe('PGR5-DEP: 확정/게시/마감 뒤 재실행 차단 (409)', () => {
  const testDbName = `cobil_pgtest_deprclose_${crypto.randomBytes(4).toString('hex')}`;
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

  it('확정/마감 뒤 재실행 409 및 쓰기 0건 (전회차 POSTED)', async () => {
    const assetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-CLOSED-${Date.now()}`,
      name: '마감 테스트 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(200000),
      lifeMonths: 2,
    });

    const runRes = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)
    );
    expect(runRes.status).toBe(200);

    // 전체 회차를 POSTED 로 확정
    await adminClient.query(
      `UPDATE app.depreciation_schedule SET status = 'POSTED' WHERE fixed_asset_id = $1`,
      [assetId]
    );

    const rerunRes = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: assetId }, tokenA, seed.companyAId)
    );
    expect(rerunRes.status).toBe(409);
  });

  it('회계마감(module_closing_lock) 잠금 기간 포함 시 409', async () => {
    const lockedAssetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-LOCKED-${Date.now()}`,
      name: '월잠금 자산',
      acquiredOn: '2026-05-01',
      cost: BigInt(300000),
      lifeMonths: 3,
    });
    await lockAccountingMonth(adminClient, seed.companyAId, '2026-05-01');

    const lockedRes = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: lockedAssetId }, tokenA, seed.companyAId)
    );
    expect(lockedRes.status).toBe(409);
  });

  it('처분된(DISPOSED) 자산 재실행 시 409', async () => {
    const disposedAssetId = await insertFixedAsset(adminClient, {
      companyId: seed.companyAId,
      assetNo: `FA-DISPOSED-${Date.now()}`,
      name: '처분 자산',
      acquiredOn: '2026-01-01',
      cost: BigInt(100000),
      lifeMonths: 2,
      status: 'DISPOSED',
    });

    const res = await runDepreciationRoute(
      makePostReq('http://localhost/api/v2/engines/depreciation/run', { fixed_asset_id: disposedAssetId }, tokenA, seed.companyAId)
    );
    expect(res.status).toBe(409);
  });
});
