import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail, PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { initLaneDb, closeLaneDb, countRows, type LaneEnv } from './fixtures/pgr3_6_env';
import { makeReq } from './fixtures/pgr3_0_fixture';

describe('PGR3-6 도메인 보안 및 경계 검증', () => {
  let env: LaneEnv;

  beforeAll(async () => {
    env = await initLaneDb();
  });

  afterAll(async () => {
    await closeLaneDb(env);
  });

  it('서버 공급 열 주입 차단 (400, 쓰기 0건)', async () => {
    const serverCols = ['company_id', 'branch_id', 'created_by', 'status', 'document_no'];
    for (const col of serverCols) {
      const before = await countRows(env, 'expense_claim');
      const res = await createResource(makeReq({
        method: 'POST', url: '/api/v2/r/expense-claims', token: env.token, companyId: env.seed.companyAId,
        body: { claimant_id: env.seed.memberAId, expense_date: '2026-11-01', [col]: 'injected' },
      }), { params: Promise.resolve({ resource: 'expense-claims' }) });
      expect(res.status).toBe(400);
      expect(await countRows(env, 'expense_claim')).toBe(before);
    }
  });

  it('타회사 ID 요청 404 차단', async () => {
    const companyBId = env.rows.companyBExpenseClaim;
    const getRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/expense-claims/${companyBId}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'expense-claims', id: companyBId }) });
    expect(getRes.status).toBe(404);

    const patchRes = await updateResource(makeReq({
      method: 'PATCH', url: `/api/v2/r/expense-claims/${companyBId}`, token: env.token, companyId: env.seed.companyAId,
      body: { row_version: 1, expense_date: '2026-11-05' },
    }), { params: Promise.resolve({ resource: 'expense-claims', id: companyBId }) });
    expect(patchRes.status).toBe(404);
  });

  it('읽기 전용 멤버의 생성 요청 403 차단 (쓰기 0건)', async () => {
    const beforeReader = await countRows(env, 'expense_claim');
    const res403 = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/expense-claims', token: env.readerToken, companyId: env.seed.companyAId,
      body: { claimant_id: env.seed.memberAId, expense_date: '2026-11-01' },
    }), { params: Promise.resolve({ resource: 'expense-claims' }) });
    expect(res403.status).toBe(403);
    expect(await countRows(env, 'expense_claim')).toBe(beforeReader);
  });

  it('readOnly 자원에 대한 POST 405 차단 (쓰기 0건)', async () => {
    const beforeRo = await countRows(env, 'bank_account');
    const res405 = await createResource(makeReq({
      method: 'POST', url: '/api/v2/r/bank-accounts', token: env.token, companyId: env.seed.companyAId,
      body: { bank_code: 'TEST', masked_account: '***TEST' },
    }), { params: Promise.resolve({ resource: 'bank-accounts' }) });
    expect(res405.status).toBe(405);
    expect(await countRows(env, 'bank_account')).toBe(beforeRo);
  });

  it('민감 열 응답 마스킹/제외 검증 (계좌 암호문, 급여 암호문 등)', async () => {
    const bankRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/bank-accounts/${env.rows.bank_account}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'bank-accounts', id: env.rows.bank_account }) });
    expect(bankRes.status).toBe(200);
    const bankRow = await bankRes.json();
    expect(bankRow.account_ciphertext).toBeUndefined();
    expect(bankRow.account_hmac).toBeUndefined();

    const payRes = await getDetail(makeReq({
      method: 'GET', url: `/api/v2/r/payroll-results/${env.rows.payroll_result}`, token: env.token, companyId: env.seed.companyAId,
    }), { params: Promise.resolve({ resource: 'payroll-results', id: env.rows.payroll_result }) });
    expect(payRes.status).toBe(200);
    const payRow = await payRes.json();
    expect(payRow.encrypted_bank_account).toBeUndefined();
    expect(payRow.calculation_snapshot).toBeUndefined();
  });
});
