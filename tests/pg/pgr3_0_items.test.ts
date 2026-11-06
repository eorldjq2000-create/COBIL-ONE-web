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

describe('PGR3-0: Items Resource Transitions', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('items');
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('items 전이: DRAFT->ACTIVE 200, ACTIVE->DRAFT 400, from 불일치 409, DISCONTINUED 에서 PATCH 409', async () => {
    const sku = `SKU-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/items',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          sku,
          name: '노트북 배터리',
          base_uom_id: env.seed.uomId,
          tracking_type: 'LOT',
        },
      }),
      { params: Promise.resolve({ resource: 'items' }) }
    );
    expect(createRes.status).toBe(201);
    const item = await createRes.json();
    expect(item.status).toBe('DRAFT');
    const itemId = item.id;

    // DRAFT -> ACTIVE 200
    const tr1 = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'DRAFT', to: 'ACTIVE' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    expect(tr1.status).toBe(200);
    const tr1Data = await tr1.json();
    expect(tr1Data.status).toBe('ACTIVE');

    // ACTIVE -> DRAFT 400 (허용되지 않는 전이)
    const tr2 = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'ACTIVE', to: 'DRAFT' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    expect(tr2.status).toBe(400);
    const tr2Err = await tr2.json();
    expect(tr2Err.error?.code).toBe('TRANSITION_NOT_ALLOWED');

    // ACTIVE -> DISCONTINUED 200
    const tr3 = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'ACTIVE', to: 'DISCONTINUED' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    expect(tr3.status).toBe(200);
    const tr3Data = await tr3.json();
    expect(tr3Data.status).toBe('DISCONTINUED');

    // 현재 DISCONTINUED 인데 from 을 ACTIVE 로 요청 -> 409 INVALID_STATE
    const trMismatch = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/items/${itemId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'ACTIVE', to: 'DISCONTINUED' },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    expect(trMismatch.status).toBe(409);
    const mismatchErr = await trMismatch.json();
    expect(mismatchErr.error?.code).toBe('INVALID_STATE');

    // DISCONTINUED 상태에서 PATCH 시도 -> 409 NOT_EDITABLE
    const patchRes = await updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/items/${itemId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          row_version: Number(tr3Data.row_version),
          name: '이름 변경 시도',
        },
      }),
      { params: Promise.resolve({ resource: 'items', id: itemId }) }
    );
    expect(patchRes.status).toBe(409);
    const patchErr = await patchRes.json();
    expect(patchErr.error?.code).toBe('NOT_EDITABLE');
  });
});
