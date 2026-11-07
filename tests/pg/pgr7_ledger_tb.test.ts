import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createLedgerEnv, destroyLedgerEnv, insertEntry, makeReq, type LedgerEnv,
} from './fixtures/pgr7_ledger_env';
import { GET as getTrialBalance } from '../../src/app/api/v2/ledger/trial-balance/route';

describe('PGR7 Ledger Trial Balance API', () => {
  let env: LedgerEnv;

  beforeAll(async () => {
    env = await createLedgerEnv();
  });

  afterAll(async () => {
    await destroyLedgerEnv(env);
  });

  beforeEach(async () => {
    await env.admin.query('TRUNCATE app.journal_line, app.journal_entry CASCADE');
  });

  it('권한 없는 사용자 요청 시 403 반환', async () => {
    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenNoPerm, companyId: env.seed.companyAId,
      search: { from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(403);
  });

  it('DRAFT 전표는 집계에서 완전 제외', async () => {
    await insertEntry(env, {
      postingDate: '2026-06-10', status: 'DRAFT',
      lines: [
        { accountId: env.accounts.cashId, debit: 50000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 50000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-06-11', status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 10000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 10000n },
      ],
    });

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    const cashRow = body.rows.find((r: any) => r.account_id === env.accounts.cashId);
    expect(cashRow).toBeDefined();
    expect(cashRow.period_debit).toBe('10000');
  });

  it('기간 경계: from 전날은 opening, from/to 당일은 period, to 익일은 제외', async () => {
    await insertEntry(env, {
      postingDate: '2026-06-14', status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 10000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 10000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-06-30', status: 'POSTED',
      lines: [
        { accountId: env.accounts.salaryId, debit: 3000n, credit: 0n },
        { accountId: env.accounts.cashId, debit: 0n, credit: 3000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-07-01', status: 'POSTED',
      lines: [
        { accountId: env.accounts.salaryId, debit: 4000n, credit: 0n },
        { accountId: env.accounts.cashId, debit: 0n, credit: 4000n },
      ],
    });

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { from: '2026-06-15', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    const cashRow = body.rows.find((r: any) => r.account_id === env.accounts.cashId);
    expect(cashRow.opening_debit).toBe('10000');
    expect(cashRow.period_credit).toBe('3000');

    const salaryRow = body.rows.find((r: any) => r.account_id === env.accounts.salaryId);
    expect(salaryRow.period_debit).toBe('3000');
    expect(salaryRow.opening_debit).toBe('0');
  });

  it('기간 시작일(from) 당일 전표가 period 에 포함됨', async () => {
    await insertEntry(env, {
      postingDate: '2026-06-01', status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 7000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 7000n },
      ],
    });

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    const cashRow = body.rows.find((r: any) => r.account_id === env.accounts.cashId);
    expect(cashRow.opening_debit).toBe('0');
    expect(cashRow.period_debit).toBe('7000');
    expect(cashRow.closing_debit).toBe('7000');
  });

  it('차변 합 = 대변 합 검증 및 normal_side CREDIT 계정의 잔액 부호', async () => {
    await insertEntry(env, {
      postingDate: '2026-06-20', status: 'POSTED',
      lines: [
        { accountId: env.accounts.revId, debit: 2000n, credit: 0n },
        { accountId: env.accounts.cashId, debit: 0n, credit: 2000n },
      ],
    });

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.totals.opening_debit).toBe(body.totals.opening_credit);
    expect(body.totals.period_debit).toBe(body.totals.period_credit);
    expect(body.totals.closing_debit).toBe(body.totals.closing_credit);
    expect(body.totals.balanced).toBe(true);

    const revRow = body.rows.find((r: any) => r.account_id === env.accounts.revId);
    expect(revRow.normal_side).toBe('CREDIT');
    expect(revRow.closing_debit).toBe('0');
    expect(revRow.closing_credit).toBe('-2000');
  });

  it('다른 회사 전표는 일체 보이지 않음', async () => {
    await insertEntry(env, {
      companyId: env.seed.companyAId, postingDate: '2026-06-11', status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 10000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 10000n },
      ],
    });
    await insertEntry(env, {
      companyId: env.seed.companyBId, postingDate: '2026-06-10', status: 'POSTED',
      lines: [
        { accountId: env.accounts.bCashId, debit: 999999n, credit: 0n },
        { accountId: env.accounts.bEquityId, debit: 0n, credit: 999999n },
      ],
    });

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/trial-balance',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getTrialBalance(req);
    const body = await res.json();
    const equityRow = body.rows.find((r: any) => r.account_id === env.accounts.equityId);
    expect(equityRow.period_credit).toBe('10000');
    const bEquityRow = body.rows.find((r: any) => r.account_id === env.accounts.bEquityId);
    expect(bEquityRow).toBeUndefined();
  });
});
