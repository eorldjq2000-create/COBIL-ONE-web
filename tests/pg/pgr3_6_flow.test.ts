import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { GET as getList, POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail, PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { initLaneDb, closeLaneDb, type LaneEnv } from './fixtures/pgr3_6_env';
import { makeReq } from './fixtures/pgr3_0_fixture';

describe('PGR3-6 도메인 대표 문서 생명주기 흐름 검증', () => {
  let env: LaneEnv;

  beforeAll(async () => {
    env = await initLaneDb();
  });

  afterAll(async () => {
    await closeLaneDb(env);
  });

  it('17절 대표 문서(fixed_asset) 생명주기: 생성 -> 목록 -> 단건 -> 수정 -> 전이 -> 비허용 전이 400 -> 취소', async () => {
    const assetNo = `FA-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
      body: {
        asset_no: assetNo, name: '테스트 서버 자산', acquired_on: '2026-11-01',
        acquisition_cost_krw: '5000000', useful_life_months: 60, residual_value_krw: '500000',
      },
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeDefined();
    expect(created.status).toBe('DRAFT');

    const listRes = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).rows.some((row: any) => row.id === created.id)).toBe(true);

    const getRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/fixed-assets/${created.id}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).id).toBe(created.id);

    const patchRes = await updateResource(makeReq({
      method: 'PATCH', url: `/api/v2/r/fixed-assets/${created.id}`, token: env.token, companyId: env.seed.companyAId,
      body: { row_version: 1, name: '테스트 서버 자산 수정' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).name).toBe('테스트 서버 자산 수정');

    const trRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/fixed-assets/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'DRAFT', to: 'ACTIVE' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(trRes.status).toBe(200);
    expect((await trRes.json()).status).toBe('ACTIVE');

    const badTrRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/fixed-assets/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'ACTIVE', to: 'DRAFT' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(badTrRes.status).toBe(400);

    const cancelRes = await cancelResource(makeReq({
      method: 'POST', url: `/api/v2/r/fixed-assets/${created.id}/cancel`, token: env.token, companyId: env.seed.companyAId,
      body: { reason: '자산 폐기 취소' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(cancelRes.status).toBe(200);
    expect((await cancelRes.json()).cancelled_at).toBeDefined();
  });

  it('18절 대표 문서(expense_claim) 생명주기: 생성(document_no) -> 목록 -> 단건 -> 수정 -> 전이 -> 취소', async () => {
    const createRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/expense-claims', token: env.token, companyId: env.seed.companyAId,
      body: { claimant_id: env.seed.memberAId, expense_date: '2026-11-01' },
    }), { params: Promise.resolve({ resource: 'expense-claims' }) });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.document_no).toMatch(/^EXP-\d{4}-\d+$/);
    expect(created.status).toBe('DRAFT');

    const listRes = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/expense-claims', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'expense-claims' }) });
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).rows.some((row: any) => row.id === created.id)).toBe(true);

    const getRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/expense-claims/${created.id}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'expense-claims', id: created.id }) });
    expect(getRes.status).toBe(200);

    const patchRes = await updateResource(makeReq({
      method: 'PATCH', url: `/api/v2/r/expense-claims/${created.id}`, token: env.token, companyId: env.seed.companyAId,
      body: { row_version: 1, expense_date: '2026-11-02' },
    }), { params: Promise.resolve({ resource: 'expense-claims', id: created.id }) });
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.row_version).toBe('2');
    expect(new Date(patched.expense_date).toISOString()).toBe(new Date('2026-11-02T00:00:00+09:00').toISOString());

    const trRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/expense-claims/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'DRAFT', to: 'SUBMITTED' },
    }), { params: Promise.resolve({ resource: 'expense-claims', id: created.id }) });
    expect(trRes.status).toBe(200);
    expect((await trRes.json()).status).toBe('SUBMITTED');

    const badTrRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/expense-claims/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'SUBMITTED', to: 'DRAFT' },
    }), { params: Promise.resolve({ resource: 'expense-claims', id: created.id }) });
    expect(badTrRes.status).toBe(400);

    const cancelRes = await cancelResource(makeReq({
      method: 'POST', url: `/api/v2/r/expense-claims/${created.id}/cancel`, token: env.token, companyId: env.seed.companyAId,
      body: { reason: '경비 청구 취소' },
    }), { params: Promise.resolve({ resource: 'expense-claims', id: created.id }) });
    expect(cancelRes.status).toBe(200);
    expect((await cancelRes.json()).cancelled_at).toBeDefined();
  });

  it('22절 대표 문서(payroll_run) 생명주기: 생성(document_no,민감열숨김) -> 목록 -> 단건 -> 수정 -> 전이 -> 취소', async () => {
    const createRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/payroll-runs', token: env.token, companyId: env.seed.companyAId,
      body: {
        period_start: '2026-11-01', period_end: '2026-11-30', formula_version: 'v1',
        input_snapshot: { sensitive: 'payroll-input' },
      },
    }), { params: Promise.resolve({ resource: 'payroll-runs' }) });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.document_no).toMatch(/^PAY-\d{4}-\d+$/);
    expect(created.status).toBe('DRAFT');
    expect(created.input_snapshot).toBeUndefined();

    const listRes = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/payroll-runs', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'payroll-runs' }) });
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.rows.some((row: any) => row.id === created.id)).toBe(true);
    for (const row of listData.rows) expect(row.input_snapshot).toBeUndefined();

    const getRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/payroll-runs/${created.id}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'payroll-runs', id: created.id }) });
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).input_snapshot).toBeUndefined();

    const patchRes = await updateResource(makeReq({
      method: 'PATCH', url: `/api/v2/r/payroll-runs/${created.id}`, token: env.token, companyId: env.seed.companyAId,
      body: { row_version: 1, formula_version: 'v2' },
    }), { params: Promise.resolve({ resource: 'payroll-runs', id: created.id }) });
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).formula_version).toBe('v2');

    const trRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/payroll-runs/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'DRAFT', to: 'CALCULATED' },
    }), { params: Promise.resolve({ resource: 'payroll-runs', id: created.id }) });
    expect(trRes.status).toBe(200);
    expect((await trRes.json()).status).toBe('CALCULATED');

    const badTrRes = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/payroll-runs/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'CALCULATED', to: 'DRAFT' },
    }), { params: Promise.resolve({ resource: 'payroll-runs', id: created.id }) });
    expect(badTrRes.status).toBe(400);

    const cancelRes = await cancelResource(makeReq({
      method: 'POST', url: `/api/v2/r/payroll-runs/${created.id}/cancel`, token: env.token, companyId: env.seed.companyAId,
      body: { reason: '급여 런 취소' },
    }), { params: Promise.resolve({ resource: 'payroll-runs', id: created.id }) });
    expect(cancelRes.status).toBe(200);
    expect((await cancelRes.json()).cancelled_at).toBeDefined();
  });
});
