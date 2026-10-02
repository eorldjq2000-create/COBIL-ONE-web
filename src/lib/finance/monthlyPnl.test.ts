import { describe, it, expect } from 'vitest';
import { buildMonthlyPnl } from './monthlyPnl';
import { StatementRawEntry } from './statements';

describe('buildMonthlyPnl', () => {
  it('3개월 구간에서 월별 손익을 산출하고 전표가 없는 달은 0으로 처리한다', () => {
    const entries: StatementRawEntry[] = [
      // 1월 전표 (매출 1,000,000원, 임차료 300,000원)
      {
        date: '2026-01-15',
        status: 'POSTED',
        lines: [
          { account_code: '101', account_name: '보통예금', debit: 1000000, credit: 0 },
          { account_code: '401', account_name: '상품매출', debit: 0, credit: 1000000 },
        ],
      },
      {
        date: '2026-01-20',
        status: 'POSTED',
        lines: [
          { account_code: '831', account_name: '지급임차료', debit: 300000, credit: 0 },
          { account_code: '101', account_name: '보통예금', debit: 0, credit: 300000 },
        ],
      },
      // 2월 전표 없음 (건너뜀)
      // 3월 전표 (매출 2,000,000원, 급여 1,500,000원)
      {
        date: '2026-03-10',
        status: 'POSTED',
        lines: [
          { account_code: '101', account_name: '보통예금', debit: 2000000, credit: 0 },
          { account_code: '401', account_name: '상품매출', debit: 0, credit: 2000000 },
        ],
      },
      {
        date: '2026-03-25',
        status: 'POSTED',
        lines: [
          { account_code: '801', account_name: '급여', debit: 1500000, credit: 0 },
          { account_code: '101', account_name: '보통예금', debit: 0, credit: 1500000 },
        ],
      },
    ];

    const result = buildMonthlyPnl(entries, '2026-01-01', '2026-03-31');

    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).toEqual({
      month: '2026-01',
      revenue: 1000000,
      expense: 300000,
      netIncome: 700000,
    });
    // 전표가 없는 달: 0
    expect(result.rows[1]).toEqual({
      month: '2026-02',
      revenue: 0,
      expense: 0,
      netIncome: 0,
    });
    expect(result.rows[2]).toEqual({
      month: '2026-03',
      revenue: 2000000,
      expense: 1500000,
      netIncome: 500000,
    });

    expect(result.totals).toEqual({
      revenue: 3000000,
      expense: 1800000,
      netIncome: 1200000,
    });
  });

  it('DRAFT 상태의 전표는 월별 손익 계산에서 제외한다', () => {
    const entries: StatementRawEntry[] = [
      {
        date: '2026-04-10',
        status: 'POSTED',
        lines: [
          { account_code: '101', debit: 500000, credit: 0 },
          { account_code: '401', debit: 0, credit: 500000 },
        ],
      },
      {
        date: '2026-04-15',
        status: 'DRAFT', // 제외되어야 함
        lines: [
          { account_code: '101', debit: 9999999, credit: 0 },
          { account_code: '401', debit: 0, credit: 9999999 },
        ],
      },
      {
        date: '2026-04-20',
        status: 'REJECTED', // 제외되어야 함
        lines: [
          { account_code: '802', debit: 5555555, credit: 0 },
          { account_code: '101', debit: 0, credit: 5555555 },
        ],
      },
    ];

    const result = buildMonthlyPnl(entries, '2026-04-01', '2026-04-30');

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].revenue).toBe(500000);
    expect(result.rows[0].expense).toBe(0);
    expect(result.rows[0].netIncome).toBe(500000);
  });
});
