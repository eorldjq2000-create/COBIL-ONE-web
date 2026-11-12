import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import {
  GET as getList,
  POST as createResource,
} from '../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';

describe('PGR3-0c: v2/r params Promise 타입 검증', () => {
  let env: TestEnv;
  let tokenA: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_0c_params');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('test-params-party')) {
      registerResources([
        {
          name: 'test-params-party',
          table: 'party',
          resourceType: 'party',
          module: 'I',
          createSchema: z
            .object({
              party_code: z.string(),
              legal_name: z.string(),
            })
            .strict(),
          updateSchema: z
            .object({
              legal_name: z.string().optional(),
            })
            .strict(),
          listColumns: ['party_code', 'legal_name'],
          cancellable: true,
          statusColumn: 'status',
          initialStatus: 'ACTIVE',
          transitions: {
            ACTIVE: ['SUSPENDED'],
            SUSPENDED: ['ACTIVE'],
          },
          beforeInsert: (row) => ({
            ...row,
            normalized_name: String(row.legal_name).replace(/\s+/g, '').toLowerCase(),
          }),
        },
      ]);
    }
  });

  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('6개 핸들러 모두 Promise<{ resource, id? }> 타입의 params 로 정상 동작한다', async () => {
    const code = `P-${crypto.randomBytes(3).toString('hex')}`;

    // 1. POST /api/v2/r/[resource]
    const createReq = makeReq({
      method: 'POST',
      url: '/api/v2/r/test-params-party',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { party_code: code, legal_name: '파라미터테스트' },
    });
    const createRes = await createResource(createReq, {
      params: Promise.resolve({ resource: 'test-params-party' }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const id = created.id;
    expect(id).toBeDefined();

    // 2. GET /api/v2/r/[resource]
    const listReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/test-params-party',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const listRes = await getList(listReq, {
      params: Promise.resolve({ resource: 'test-params-party' }),
    });
    expect(listRes.status).toBe(200);

    // 3. GET /api/v2/r/[resource]/[id]
    const getReq = makeReq({
      method: 'GET',
      url: `/api/v2/r/test-params-party/${id}`,
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const getRes = await getDetail(getReq, {
      params: Promise.resolve({ resource: 'test-params-party', id }),
    });
    expect(getRes.status).toBe(200);

    // 4. PATCH /api/v2/r/[resource]/[id]
    const patchReq = makeReq({
      method: 'PATCH',
      url: `/api/v2/r/test-params-party/${id}`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { legal_name: '수정테스트', row_version: 1 },
    });
    const patchRes = await updateResource(patchReq, {
      params: Promise.resolve({ resource: 'test-params-party', id }),
    });
    expect(patchRes.status).toBe(200);

    // 5. POST /api/v2/r/[resource]/[id]/transition
    const transReq = makeReq({
      method: 'POST',
      url: `/api/v2/r/test-params-party/${id}/transition`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { from: 'ACTIVE', to: 'SUSPENDED' },
    });
    const transRes = await transitionResource(transReq, {
      params: Promise.resolve({ resource: 'test-params-party', id }),
    });
    expect(transRes.status).toBe(200);

    // 6. POST /api/v2/r/[resource]/[id]/cancel
    const cancelReq = makeReq({
      method: 'POST',
      url: `/api/v2/r/test-params-party/${id}/cancel`,
      token: tokenA,
      companyId: env.seed.companyAId,
      body: { reason: '테스트취소' },
    });
    const cancelRes = await cancelResource(cancelReq, {
      params: Promise.resolve({ resource: 'test-params-party', id }),
    });
    expect(cancelRes.status).toBe(200);
  });
});
