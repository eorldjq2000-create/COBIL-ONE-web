import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createLedgerEnv, destroyLedgerEnv, insertEntry, makeReq, type LedgerEnv,
} from './fixtures/pgr7_ledger_env';
import { GET as getGeneralLedger } from '../../src/app/api/v2/ledger/general-ledger/route';

describe('PGR7 General Ledger Boundaries API', () => {
  let env: LedgerEnv;

  beforeAll(async () => {
    env = await createLedgerEnv();
  });

  afterAll(async () => {
    await destroyLedgerEnv(env);
  });

  it('기간 시작일(from) 당일 전표가 period 에 포함됨', async () => {
    const entries = [
      { postingDate: '2026-05-31', debit: 10000n, credit: 0n },
      { postingDate: '2026-06-01', debit: 55000n, credit: 0n },
      { postingDate: '2026-06-30', debit: 0n, credit: 5000n },
      { postingDate: '2026-07-01', debit: 7000n, credit: 0n },
    ];
    const entryIds: string[] = [];
    for (const entry of entries) {
      entryIds.push(await insertEntry(env, {
        postingDate: entry.postingDate, status: 'POSTED',
        lines: [
          { accountId: env.accounts.arId, debit: entry.debit, credit: entry.credit },
          { accountId: env.accounts.revId, debit: entry.credit, credit: entry.debit },
        ],
      }));
    }

    const req = makeReq({
      method: 'GET', url: '/api/v2/ledger/general-ledger',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { account_id: env.accounts.arId, from: '2026-06-01', to: '2026-06-30' },
    });
    const res = await getGeneralLedger(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.opening_balance).toBe('10000');
    expect(body.rows).toHaveLength(2);
    expect(body.rows[0]).toMatchObject({
      posting_date: '2026-06-01', debit: '55000', credit: '0',
      running_balance: '65000', journal_entry_id: entryIds[1],
    });
    expect(body.rows[1]).toMatchObject({
      posting_date: '2026-06-30', debit: '0', credit: '5000',
      running_balance: '60000', journal_entry_id: entryIds[2],
    });
    expect(body.closing_balance).toBe('60000');
    expect(body.next_cursor).toBeNull();
  });

  it('다른 회사 전표는 일체 보이지 않음', async () => {
    await insertEntry(env, {
      companyId: env.seed.companyAId, postingDate: '2026-05-31', status: 'POSTED',
      lines: [
        { accountId: env.accounts.cashId, debit: 25000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 25000n },
      ],
    });
    const aEntryId = await insertEntry(env, {
      companyId: env.seed.companyAId, postingDate: '2026-06-15', status: 'POSTED',
      description: 'A사 전표',
      lines: [
        { accountId: env.accounts.cashId, debit: 0n, credit: 5000n },
        { accountId: env.accounts.equityId, debit: 5000n, credit: 0n },
      ],
    });
    await insertEntry(env, {
      companyId: env.seed.companyBId, postingDate: '2026-05-31', status: 'POSTED',
      lines: [
        { accountId: env.accounts.bCashId, debit: 900000n, credit: 0n },
        { accountId: env.accounts.bEquityId, debit: 0n, credit: 900000n },
      ],
    });
    const bEntryId = await insertEntry(env, {
      companyId: env.seed.companyBId, postingDate: '2026-06-15', status: 'POSTED',
      description: 'B사 전표',
      lines: [
        { accountId: env.accounts.bCashId, debit: 777777n, credit: 0n },
        { accountId: env.accounts.bEquityId, debit: 0n, credit: 777777n },
      ],
    });

    const reqA = makeReq({
      method: 'GET', url: '/api/v2/ledger/general-ledger',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { account_id: env.accounts.cashId, from: '2026-06-01', to: '2026-06-30' },
    });
    const resA = await getGeneralLedger(reqA);
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.opening_balance).toBe('25000');
    expect(bodyA.rows).toHaveLength(1);
    expect(bodyA.rows[0]).toMatchObject({
      journal_entry_id: aEntryId,
      description: 'A사 전표', debit: '0', credit: '5000', running_balance: '20000',
    });
    expect(bodyA.rows.some((row: { journal_entry_id: string; description: string }) =>
      row.journal_entry_id === bEntryId || row.description === 'B사 전표')).toBe(false);
    expect(bodyA.closing_balance).toBe('20000');

    const reqB = makeReq({
      method: 'GET', url: '/api/v2/ledger/general-ledger',
      token: env.tokenB, companyId: env.seed.companyBId,
      search: { account_id: env.accounts.bCashId, from: '2026-06-01', to: '2026-06-30' },
    });
    const resB = await getGeneralLedger(reqB);
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();
    expect(bodyB.opening_balance).toBe('900000');
    expect(bodyB.rows).toHaveLength(1);
    expect(bodyB.rows[0]).toMatchObject({
      journal_entry_id: bEntryId, description: 'B사 전표',
      debit: '777777', credit: '0', running_balance: '1677777',
    });
    expect(bodyB.closing_balance).toBe('1677777');

    const reqCross = makeReq({
      method: 'GET', url: '/api/v2/ledger/general-ledger',
      token: env.tokenA, companyId: env.seed.companyAId,
      search: { account_id: env.accounts.bCashId, from: '2026-06-01', to: '2026-06-30' },
    });
    const resCross = await getGeneralLedger(reqCross);
    expect(resCross.status).toBe(404);
  });
});
