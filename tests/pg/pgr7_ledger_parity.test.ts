import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createLedgerEnv, destroyLedgerEnv, insertEntry, makeReq, type LedgerEnv,
} from './fixtures/pgr7_ledger_env';
import { GET as getTrialBalance } from '../../src/app/api/v2/ledger/trial-balance/route';
import { buildTrialBalance, StatementRawEntry } from '../../src/lib/finance/statements';

describe('PGR7 Ledger Parity: DB Trial Balance vs Old buildTrialBalance', () => {
  let env: LedgerEnv;

  beforeAll(async () => {
    env = await createLedgerEnv();
  });

  afterAll(async () => {
    await destroyLedgerEnv(env);
  });

  async function compareParity(
    from: string,
    to: string,
    rawEntries: StatementRawEntry[]
  ) {
    const oldResult = buildTrialBalance(rawEntries, from, to);

    const req = makeReq({
      method: 'GET',
      url: '/api/v2/ledger/trial-balance',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      search: { from, to },
    });
    const res = await getTrialBalance(req);
    expect(res.status).toBe(200);
    const apiResult = await res.json();

    for (const oldRow of oldResult.rows) {
      const apiRow = apiResult.rows.find((r: any) => r.code === oldRow.code);
      expect(apiRow, `계정 ${oldRow.code} 가 API 결과에 존재해야 함`).toBeDefined();
      expect(apiRow.opening_debit).toBe(String(oldRow.openingDebit));
      expect(apiRow.opening_credit).toBe(String(oldRow.openingCredit));
      expect(apiRow.period_debit).toBe(String(oldRow.periodDebit));
      expect(apiRow.period_credit).toBe(String(oldRow.periodCredit));

      if (apiRow.normal_side === 'DEBIT') {
        expect(apiRow.closing_debit).toBe(String(oldRow.closingBalance));
        expect(apiRow.closing_credit).toBe('0');
      } else {
        expect(apiRow.closing_credit).toBe(String(oldRow.closingBalance));
        expect(apiRow.closing_debit).toBe('0');
      }
    }
  }

  it('대조 쌍 1: 기초 잔액만 있는 단일 거래 세트', async () => {
    await insertEntry(env, {
      postingDate: '2026-01-10',
      lines: [
        { accountId: env.accounts.cashId, debit: 500000n, credit: 0n },
        { accountId: env.accounts.equityId, debit: 0n, credit: 50000n },
        { accountId: env.accounts.revId, debit: 0n, credit: 450000n },
      ],
    });

    const raw: StatementRawEntry[] = [
      {
        date: '2026-01-10',
        status: 'POSTED',
        lines: [
          { account_code: '101', debit: 500000, credit: 0 },
          { account_code: '331', debit: 0, credit: 50000 },
          { account_code: '401', debit: 0, credit: 450000 },
        ],
      },
    ];

    await compareParity('2026-02-01', '2026-02-28', raw);
  });

  it('대조 쌍 2: 당기 거래만 있는 복수 거래 세트 (매출 + 비용)', async () => {
    await insertEntry(env, {
      postingDate: '2026-03-05',
      lines: [
        { accountId: env.accounts.salaryId, debit: 80000n, credit: 0n },
        { accountId: env.accounts.cashId, debit: 0n, credit: 80000n },
      ],
    });

    const raw: StatementRawEntry[] = [
      {
        date: '2026-01-10',
        status: 'POSTED',
        lines: [
          { account_code: '101', debit: 500000, credit: 0 },
          { account_code: '331', debit: 0, credit: 50000 },
          { account_code: '401', debit: 0, credit: 450000 },
        ],
      },
      {
        date: '2026-03-05',
        status: 'POSTED',
        lines: [
          { account_code: '801', debit: 80000, credit: 0 },
          { account_code: '101', debit: 0, credit: 80000 },
        ],
      },
    ];

    await compareParity('2026-03-01', '2026-03-31', raw);
  });

  it('대조 쌍 3: 기초 잔액과 당기 거래가 공존하는 복합 거래 세트', async () => {
    await insertEntry(env, {
      postingDate: '2026-04-12',
      lines: [
        { accountId: env.accounts.arId, debit: 110000n, credit: 0n },
        { accountId: env.accounts.revId, debit: 0n, credit: 100000n },
        { accountId: env.accounts.vatId, debit: 0n, credit: 10000n },
      ],
    });

    const raw: StatementRawEntry[] = [
      {
        date: '2026-01-10',
        status: 'POSTED',
        lines: [
          { account_code: '101', debit: 500000, credit: 0 },
          { account_code: '331', debit: 0, credit: 50000 },
          { account_code: '401', debit: 0, credit: 450000 },
        ],
      },
      {
        date: '2026-03-05',
        status: 'POSTED',
        lines: [
          { account_code: '801', debit: 80000, credit: 0 },
          { account_code: '101', debit: 0, credit: 80000 },
        ],
      },
      {
        date: '2026-04-12',
        status: 'POSTED',
        lines: [
          { account_code: '108', debit: 110000, credit: 0 },
          { account_code: '401', debit: 0, credit: 100000 },
          { account_code: '255', debit: 0, credit: 10000 },
        ],
      },
    ];

    await compareParity('2026-04-01', '2026-04-30', raw);
  });
});
