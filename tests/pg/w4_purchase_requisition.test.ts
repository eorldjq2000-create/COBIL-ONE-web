import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { callSubmitRequisition } from './fixtures/w4_p_api';
import { POST as cancelResourceRoute } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as createDocRoute } from '../../src/app/api/v2/d/[doc]/route';
import { fetchRequisitionsApi } from '../../src/app/[lang]/orders/request/components/useRequisitions';

describe('W4-PU1: 구매요청(PR) 화면 및 결재 상신 v2 연결 계약 검증', () => {
  let env: PurchasingTestEnv;

  beforeAll(async () => {
    env = await initPurchasingDb('w4_pu1');
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('should load requisitions from /api/v2/r/purchase-requisitions and submit approval via v2', async () => {
    let pr1Id = '';
    let pr2Id = '';

    await withAdmin(env, async (c) => {
      // 1. 제출 대상 구매요청 및 품목 행 생성
      const pr1 = await c.query(
        `INSERT INTO app.purchase_requisition (id, company_id, document_no, request_date, status, row_version)
         VALUES ($1, $2, 'PR-2026-TEST01', '2026-11-10', 'DRAFT', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      pr1Id = pr1.rows[0].id;
      await c.query(
        `INSERT INTO app.purchase_requisition_line (id, company_id, requisition_id, line_no, item_id, quantity)
         VALUES ($1, $2, $3, 1, $4, 10)`,
        [crypto.randomUUID(), env.seed.companyAId, pr1Id, env.seed.itemId]
      );

      // 2. 취소 대상 구매요청 생성
      const pr2 = await c.query(
        `INSERT INTO app.purchase_requisition (id, company_id, document_no, request_date, status, row_version)
         VALUES ($1, $2, 'PR-2026-TEST02', '2026-11-10', 'DRAFT', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      pr2Id = pr2.rows[0].id;
    });

    // 1. mockFetch 기반 클라이언트 호출 검증
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rows: [] }),
    });
    vi.stubGlobal('fetch', mockFetch);

    await fetchRequisitionsApi(env.seed.companyAId);
    expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/purchase-requisitions', expect.anything());

    // 2. 결재 상신 v2 라우트 호출 검증
    const submitRes = await callSubmitRequisition(pr1Id, {
      ...a(),
      body: { row_version: 1 },
    });
    expect(submitRes.status).toBe(200);

    // 3. 취소 v2 라우트 호출 검증
    const cancelReq = makeReq({
      method: 'POST',
      url: `/api/v2/r/purchase-requisitions/${pr2Id}/cancel`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: { reason: '시험 취소 사유' },
    });
    const cancelResponse = await cancelResourceRoute(cancelReq, {
      params: Promise.resolve({ resource: 'purchase-requisitions', id: pr2Id }),
    });
    const cancelRes = {
      status: cancelResponse.status,
      body: await cancelResponse.json().catch(() => ({})),
    };
    expect(cancelRes.status).toBe(200);
  });

  it('should support creating purchase requisition via /api/v2/d/purchase-requisitions', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/d/purchase-requisitions',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        header: {
          request_date: '2026-11-10',
          title: 'W4-PU1 신규 구매요청',
          reason: '신규 자재 요청',
          department_id: 'DEPT-01',
        },
        lines: [
          {
            item_id: env.seed.itemId,
            quantity: '5',
            required_on: '2026-11-15',
          },
        ],
      },
    });

    const response = await createDocRoute(req, {
      params: Promise.resolve({ doc: 'purchase-requisitions' }),
    });
    const res = {
      status: response.status,
      body: await response.json().catch(() => ({})),
    };

    expect(res.status).toBe(201);
    expect(res.body.header.id).toBeDefined();
    expect(res.body.lines.length).toBe(1);
  });
});
