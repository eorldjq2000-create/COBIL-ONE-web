import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as createResource, GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { initR5Db, closeR5Db, type R5Env } from './fixtures/pgr8_r5_env';
import { makeReq } from './fixtures/pgr3_0_fixture';

describe('PGR8-R5 자원 보강 (재무·고정자산·통합 잔여)', () => {
  let env: R5Env;

  beforeAll(async () => {
    env = await initR5Db();
  });

  afterAll(async () => {
    await closeR5Db(env);
  });

  it('생성→목록 응답에 새 열(depreciation_method, opening_accumulated_depreciation_krw)이 나온다', async () => {
    const assetNo = `FA-R5-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
      body: {
        asset_no: assetNo,
        name: '정률법 테스트 자산',
        acquired_on: '2026-11-01',
        acquisition_cost_krw: '10000000',
        useful_life_months: 60,
        residual_value_krw: '1000000',
        depreciation_method: 'DECLINING_BALANCE',
        opening_accumulated_depreciation_krw: '2000000',
      },
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });

    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeDefined();
    expect(created.depreciation_method).toBe('DECLINING_BALANCE');
    expect(created.opening_accumulated_depreciation_krw).toBe('2000000');

    const listRes = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    const found = listBody.rows.find((row: any) => row.id === created.id);
    expect(found).toBeDefined();
    expect(found.depreciation_method).toBe('DECLINING_BALANCE');
    expect(found.opening_accumulated_depreciation_krw).toBe('2000000');

    const detailRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/fixed-assets/${created.id}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.depreciation_method).toBe('DECLINING_BALANCE');
    expect(detail.opening_accumulated_depreciation_krw).toBe('2000000');
  });

  it('다른 회사 데이터는 보이지 않는다 (테넌트 격리)', async () => {
    const compBAssetNo = `FA-COMPB-${crypto.randomBytes(3).toString('hex')}`;
    const insertRes = await env.admin.query(
      `INSERT INTO app.fixed_asset
       (company_id, asset_no, name, acquired_on, acquisition_cost_krw, useful_life_months,
        residual_value_krw, depreciation_method, opening_accumulated_depreciation_krw)
       VALUES ($1, $2, 'B사 자산', '2026-11-01', 5000000, 36, 0, 'STRAIGHT_LINE', 0)
       RETURNING id`,
      [env.seed.companyBId, compBAssetNo]
    );
    const compBAssetId = insertRes.rows[0].id as string;

    const listRes = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });
    const listBody = await listRes.json();
    expect(listBody.rows.some((row: any) => row.id === compBAssetId)).toBe(false);

    const detailRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/fixed-assets/${compBAssetId}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: compBAssetId }) });
    expect(detailRes.status).toBe(404);
  });

  it('금지 전이 및 readOnly 위반 거부', async () => {
    const assetNo = `FA-STATE-${crypto.randomBytes(3).toString('hex')}`;
    const createRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/fixed-assets', token: env.token, companyId: env.seed.companyAId,
      body: {
        asset_no: assetNo, name: '전이 상태 자산', acquired_on: '2026-11-01',
        acquisition_cost_krw: '3000000', useful_life_months: 24,
      },
    }), { params: Promise.resolve({ resource: 'fixed-assets' }) });
    const created = await createRes.json();

    const okTr = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/fixed-assets/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'DRAFT', to: 'ACTIVE' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(okTr.status).toBe(200);

    const badTr = await transitionResource(makeReq({
      method: 'POST', url: `/api/v2/r/fixed-assets/${created.id}/transition`, token: env.token, companyId: env.seed.companyAId,
      body: { from: 'ACTIVE', to: 'DRAFT' },
    }), { params: Promise.resolve({ resource: 'fixed-assets', id: created.id }) });
    expect(badTr.status).toBe(400);

    const roRes = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/depreciation-schedules', token: env.token, companyId: env.seed.companyAId,
      body: { fixed_asset_id: created.id, posting_date: '2026-11-30', amount_krw: '100000' },
    }), { params: Promise.resolve({ resource: 'depreciation-schedules' }) });
    expect(roRes.status).toBe(405);
  });

  it('비밀·개인정보 원문 미저장 및 가림 열 보호', async () => {
    const listBank = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/bank-accounts', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'bank-accounts' }) });
    const bankBody = await listBank.json();
    for (const row of bankBody.rows) {
      expect(row).not.toHaveProperty('account_ciphertext');
      expect(row).not.toHaveProperty('account_hmac');
    }

    const listTx = await getList(makeReq({
      method: 'GET', url: '/api/v2/r/bank-transactions', token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'bank-transactions' }) });
    const txBody = await listTx.json();
    for (const row of txBody.rows) {
      expect(row).not.toHaveProperty('raw_payload');
      expect(row).not.toHaveProperty('raw_hash');
    }
  });
});
