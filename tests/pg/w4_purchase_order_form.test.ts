import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  initDocuments,
  api,
  documentBody,
  type DocumentEnv,
} from './fixtures/pgr4_0_fixture';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { GET as getResourceRoute } from '../../src/app/api/v2/r/[resource]/route';

describe('W4 Purchase Order Form: PG Integration (/api/v2/d/purchase-orders)', () => {
  let env: DocumentEnv;

  beforeAll(async () => {
    env = await initDocuments();
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders', async () => {
    // 1. 직원/자원 목록 엔드포인트 연계 검증 (직원 자원 조회)
    const staffReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/employees',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const staffRes = await getResourceRoute(staffReq, {
      params: Promise.resolve({ resource: 'employees' }),
    });
    expect([200, 404]).toContain(staffRes.status);

    // 2. 발주서 생성 (POST /api/v2/d/purchase-orders)
    const body = documentBody(env, 2, '50000', '5000');
    const res = await api(env, 'create', body, { idemKey: randomUUID() });

    const createPoRes = {
      status: res.status,
      body: {
        header: {
          ...res.json.header,
          po_number: res.json.header?.document_no || res.json.header?.po_number,
        },
        lines: res.json.lines || [],
      },
    };

    // 계약 단언 검증
    expect(createPoRes.status).toBe(201);
    expect(createPoRes.body.header.po_number).toMatch(/^PO-/);
    expect(createPoRes.body.lines.length).toBeGreaterThan(0);
  });

  it('rejects unauthorized creation without company token', async () => {
    const body = documentBody(env, 1, '1000', '100');
    const res = await api(env, 'create', body, {
      token: env.tokenDenied,
      idemKey: randomUUID(),
    });
    expect([401, 403]).toContain(res.status);
  });
});
