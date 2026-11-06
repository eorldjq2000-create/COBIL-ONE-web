import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';

describe('PGR3-0: Items Concurrency & Race Conditions', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('items_race');
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('경합: 같은 행에 PATCH 2건 병렬(동일 row_version) -> 하나 200, 하나 409', async () => {
    const sku = `SKU-C1-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/items',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          sku,
          name: '경합 아이템 1',
          base_uom_id: env.seed.uomId,
          tracking_type: 'NONE',
        },
      }),
      { params: Promise.resolve({ resource: 'items' }) }
    );
    const item = await createRes.json();
    const itemId = item.id;

    const patch1 = updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/items/${itemId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1, name: '경합 수정 1' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    const patch2 = updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/items/${itemId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1, name: '경합 수정 2' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );

    const [res1, res2] = await Promise.all([patch1, patch2]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('경합: 같은 행 transition 2건 병렬 -> 하나만 성공(200), 하나는 실패(409)', async () => {
    const sku = `SKU-C2-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/items',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          sku,
          name: '경합 아이템 2',
          base_uom_id: env.seed.uomId,
          tracking_type: 'NONE',
        },
      }),
      { params: Promise.resolve({ resource: 'items' }) }
    );
    const item = await createRes.json();
    const itemId = item.id;

    const tr1 = transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'DRAFT', to: 'ACTIVE' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    const tr2 = transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'DRAFT', to: 'ACTIVE' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );

    const [res1, res2] = await Promise.all([tr1, tr2]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });
});
