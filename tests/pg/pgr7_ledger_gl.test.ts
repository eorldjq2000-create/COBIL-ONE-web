import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createLedgerEnv, destroyLedgerEnv, insertEntry, makeReq, type LedgerEnv,
} from './fixtures/pgr7_ledger_env';
import { GET as getGeneralLedger } from '../../src/app/api/v2/ledger/general-ledger/route';

describe('PGR7 General Ledger API', () => {
  let env: LedgerEnv;

  beforeAll(async () => {
    env = await createLedgerEnv();
  });

  afterAll(async () => {
    await destroyLedgerEnv(env);
  });

  it('권한 없는 사용자 요청 시 403 반환', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/general-ledger',
      token: env.tokenNoPerm,
      companyId: env.seed.companyAId,
      search: { account_id: env.accounts.cashId, from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getGeneralLedger(req);
    expect(res.status).toBe(403);
  });

  it('DRAFT 제외 및 기간 경계(opening_balance, rows, closing_balance)', async () => {
    await insertEntry(env, {
      postingDate: '2026-05-10',
      status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 100000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 100000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-06-05',
      status: 'DRAFT',
      lines: [
        { accountId: env.accounts.cashId, debit: 99999n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 99999n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-06-15',
      status: 'POSTED',
      description: '급여 지급',
      lines: [
        { accountId: env.accounts.salaryId, debit: 20000n, credit: 0n },
        { accountId: env.accounts.cashId, debit: 0n, credit: 20000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-06-20',
      status: 'POSTED',
      description: '매출 수금',
      lines: [
        { accountId: env.accounts.cashId, debit: 30000n, credit: 0n },
        { accountId: env.accounts.revId, debit: 0n, credit: 30000n },
      ],
    });
    await insertEntry(env, {
      postingDate: '2026-07-05',
      status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 50000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 50000n },
      ],
    });

    const req = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/general-ledger',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { account_id: env.accounts.cashId, from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getGeneralLedger(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.opening_balance).toBe('100000');
    expect(body.rows).toHaveLength(2);
    expect(body.rows[0].posting_date).toBe('2026-06-15');
    expect(body.rows[0].debit).toBe('0');
    expect(body.rows[0].credit).toBe('20000');
    expect(body.rows[0].running_balance).toBe('80000');

    expect(body.rows[1].posting_date).toBe('2026-06-20');
    expect(body.rows[1].debit).toBe('30000');
    expect(body.rows[1].credit).toBe('0');
    expect(body.rows[1].running_balance).toBe('110000');
    expect(body.closing_balance).toBe('110000');
  });

  it('normal_side CREDIT 계정 running_balance 누적 검증', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/general-ledger',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { account_id: env.accounts.equityId, from: '2026-05-01', to: '2026-06-30' },
    });
    const res = await getGeneralLedger(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.opening_balance).toBe('0');
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].credit).toBe('100000');
    expect(body.rows[0].running_balance).toBe('100000');
    expect(body.closing_balance).toBe('100000');
  });

  it('limit 및 cursor 페이징 동작 검증', async () => {
    const reqPage1 = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/general-ledger',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { account_id: env.accounts.cashId, from: '2026-06-01', to: '2026-06-30', limit: 1 },
    });
    const resPage1 = await getGeneralLedger(reqPage1);
    expect(resPage1.status).toBe(200);
    const body1 = await resPage1.json();
    expect(body1.rows).toHaveLength(1);
    expect(body1.next_cursor).toBeTruthy();

    const reqPage2 = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/general-ledger',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: {
        account_id: env.accounts.cashId, from: '2026-06-01', to: '2026-06-30',
        limit: 1, cursor: body1.next_cursor,
      },
    });
    const resPage2 = await getGeneralLedger(reqPage2);
    expect(resPage2.status).toBe(200);
    const body2 = await resPage2.json();
    expect(body2.rows).toHaveLength(1);
    expect(body2.rows[0].running_balance).toBe('110000');
  });

});
