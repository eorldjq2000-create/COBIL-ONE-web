import { describe, expect, it } from 'vitest';
import {
  buildTrialBalance,
  buildIncomeStatement,
  buildBalanceSheet,
  StatementRawEntry,
} from './statements';

describe('Financial Statements Engine (statements.ts)', () => {
  const baseEntries: StatementRawEntry[] = [
    // ① 매출: 외상매출금(108) 110,000 / 상품매출(401) 100,000, 부가세예수금(255) 10,000
    {
      id: 'e-1',
      date: '2026-03-01',
      status: 'POSTED',
      lines: [
        { account_code: '108', account_name: '외상매출금', debit: 110000, credit: 0 },
        { account_code: '401', account_name: '상품매출', debit: 0, credit: 100000 },
        { account_code: '255', account_name: '부가세예수금', debit: 0, credit: 10000 },
      ],
    },
    // ② 수금: 보통예금(103) 110,000 / 외상매출금(108) 110,000
    {
      id: 'e-2',
      date: '2026-03-05',
      status: 'POSTED',
      lines: [
        { account_code: '103', account_name: '보통예금', debit: 110000, credit: 0 },
        { account_code: '108', account_name: '외상매출금', debit: 0, credit: 110000 },
      ],
    },
    // ③ 급여: 급여(801) 50,000 / 예수금(254) 5,000, 미지급금(253) 45,000
    {
      id: 'e-3',
      date: '2026-03-10',
      status: 'APPROVED',
      lines: [
        { account_code: '801', account_name: '급여', debit: 50000, credit: 0 },
        { account_code: '254', account_name: '예수금', debit: 0, credit: 5000 },
        { account_code: '253', account_name: '미지급금', debit: 0, credit: 45000 },
      ],
    },
    // ④ 급여 지급: 미지급금(253) 45,000 / 보통예금(103) 45,000
    {
      id: 'e-4',
      date: '2026-03-15',
      status: 'POSTED',
      lines: [
        { account_code: '253', account_name: '미지급금', debit: 45000, credit: 0 },
        { account_code: '103', account_name: '보통예금', debit: 0, credit: 45000 },
      ],
    },
    // ⑤ 감가상각: 감가상각비(818) 10,000 / 감가상각누계액(213) 10,000
    {
      id: 'e-5',
      date: '2026-03-20',
      status: 'POSTED',
      lines: [
        { account_code: '818', account_name: '감가상각비', debit: 10000, credit: 0 },
        { account_code: '213', account_name: '감가상각누계액', debit: 0, credit: 10000 },
      ],
    },
  ];

  it('기본 5개 전표: 시산표 차대 일치, 손익 순이익 계산, 재무상태표 일치 및 213 음수 검증', () => {
    const tb = buildTrialBalance(baseEntries, '2026-01-01', '2026-03-31');
    expect(tb.balanced).toBe(true);
    expect(tb.totals.periodDebit).toBe(325000);
    expect(tb.totals.periodCredit).toBe(325000);
    expect(tb.warnings.skippedNoLines).toBe(0);
    expect(tb.warnings.unknownAccounts).toHaveLength(0);

    const is = buildIncomeStatement(tb);
    // 순이익 = 401(100,000) - 801(50,000) - 818(10,000) = 40,000
    expect(is.totalRevenue).toBe(100000);
    expect(is.totalExpense).toBe(60000);
    expect(is.netIncome).toBe(40000);

    const bs = buildBalanceSheet(tb);
    // 213(감가상각누계액)은 자산에서 음수(-10,000)
    const acc213 = bs.assets.find((a) => a.code === '213');
    expect(acc213?.amount).toBe(-10000);

    // 자산(보통예금 65,000 + 감가상각누계액 -10,000 = 55,000)
    expect(bs.totalAssets).toBe(55000);
    // 부채(예수금 5,000 + 부가세예수금 10,000 = 15,000)
    expect(bs.totalLiabilities).toBe(15000);
    // 자본(당기순이익 미처분 = 40,000)
    expect(bs.retainedEarnings).toBe(40000);
    expect(bs.totalEquity).toBe(40000);
    expect(bs.balanced).toBe(true);
  });

  it('DRAFT 및 REJECTED 전표는 집계에서 제외된다', () => {
    const entriesWithDraft: StatementRawEntry[] = [
      ...baseEntries,
      {
        id: 'draft-1',
        date: '2026-03-22',
        status: 'DRAFT',
        lines: [
          { account_code: '101', debit: 999999, credit: 0 },
          { account_code: '401', debit: 0, credit: 999999 },
        ],
      },
      {
        id: 'rej-1',
        date: '2026-03-23',
        status: 'REJECTED',
        lines: [
          { account_code: '101', debit: 888888, credit: 0 },
          { account_code: '401', debit: 0, credit: 888888 },
        ],
      },
    ];

    const tb = buildTrialBalance(entriesWithDraft, '2026-01-01', '2026-03-31');
    expect(tb.totals.periodDebit).toBe(325000);
    const is = buildIncomeStatement(tb);
    expect(is.netIncome).toBe(40000);
  });

  it('계정표에 없는 코드는 category 미분류 및 unknownAccounts 경고에 추가된다', () => {
    const entriesWithUnknown: StatementRawEntry[] = [
      ...baseEntries,
      {
        id: 'unk-1',
        date: '2026-03-25',
        status: 'POSTED',
        lines: [
          { account_code: '999', debit: 5000, credit: 0 },
          { account_code: '103', debit: 0, credit: 5000 },
        ],
      },
    ];

    const tb = buildTrialBalance(entriesWithUnknown, '2026-01-01', '2026-03-31');
    expect(tb.warnings.unknownAccounts).toContain('999');
    const unknownRow = tb.rows.find((r) => r.code === '999');
    expect(unknownRow?.category).toBe('미분류');
  });

  it('lines 없는 전표는 건너뛰고 skippedNoLines 로 집계된다', () => {
    const entriesWithEmpty: StatementRawEntry[] = [
      ...baseEntries,
      { id: 'empty-1', date: '2026-03-26', status: 'POSTED', lines: [] },
      { id: 'empty-2', date: '2026-03-27', status: 'POSTED', lines: null },
    ];

    const tb = buildTrialBalance(entriesWithEmpty, '2026-01-01', '2026-03-31');
    expect(tb.warnings.skippedNoLines).toBe(2);
    expect(tb.totals.periodDebit).toBe(325000);
  });

  it('from 이전 전표는 opening으로 처리되어 손익에서 빠지고 재무상태표에는 포함된다', () => {
    const entriesWithPrior: StatementRawEntry[] = [
      // 2025-12-31 전기 이월 자본금 & 현금
      {
        id: 'prior-1',
        date: '2025-12-31',
        status: 'POSTED',
        lines: [
          { account_code: '101', account_name: '현금', debit: 500000, credit: 0 },
          { account_code: '331', account_name: '자본금', debit: 0, credit: 500000 },
        ],
      },
      ...baseEntries,
    ];

    const tb = buildTrialBalance(entriesWithPrior, '2026-01-01', '2026-03-31');
    expect(tb.totals.openingDebit).toBe(500000);
    expect(tb.totals.openingCredit).toBe(500000);
    expect(tb.totals.periodDebit).toBe(325000);

    const is = buildIncomeStatement(tb);
    // 전기 전표는 기간 손익에 영향 없음
    expect(is.netIncome).toBe(40000);

    const bs = buildBalanceSheet(tb);
    // 자산에 현금 500,000 포함
    const cash = bs.assets.find((a) => a.code === '101');
    expect(cash?.amount).toBe(500000);
    expect(bs.totalAssets).toBe(555000);
    // 자본금 500,000 + 순이익 40,000 = 540,000
    expect(bs.totalEquity).toBe(540000);
    expect(bs.totalLiabilities).toBe(15000);
    expect(bs.balanced).toBe(true);
  });
});
