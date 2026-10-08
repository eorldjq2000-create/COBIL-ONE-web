import { describe, expect, it } from 'vitest';
import {
  journalCrosscheck,
  journalCrosscheckDetailed,
} from './journalCrosscheck.logic';

describe('journalCrosscheck.logic - 예수금(254) 및 급여공제 대조 테스트', () => {
  it('전표가 없으면 null 을 반환한다 (재무 모듈 미구독 / 전표 미작성)', () => {
    const payrolls = [{ deduction: 500000 }];
    expect(journalCrosscheck(payrolls, null)).toBeNull();
    expect(journalCrosscheck(payrolls, undefined)).toBeNull();
    expect(journalCrosscheck(payrolls, [])).toBeNull();
    expect(journalCrosscheckDetailed(payrolls, null)).toBeNull();
    expect(journalCrosscheckDetailed(payrolls, [])).toBeNull();
  });

  it('연간 254 예수금 합계 vs Payrolls deduction 차이 0원이면 경고 없음 (null)', () => {
    const payrolls = [
      { deduction: 300000 },
      { deduction: 300000 },
    ];
    const journalEntries = [
      {
        lines: [
          { account_code: '801', debit: 3000000, credit: 0 },
          { account_code: '254', debit: 0, credit: 600000 },
          { account_code: '253', debit: 0, credit: 2400000 },
        ],
      },
    ];
    const warning = journalCrosscheck(payrolls, journalEntries);
    expect(warning).toBeNull();

    const detail = journalCrosscheckDetailed(payrolls, journalEntries);
    expect(detail).not.toBeNull();
    expect(detail?.warning).toBeNull();
    expect(detail?.diff).toBe(0);
    expect(detail?.journalSum).toBe(600000);
    expect(detail?.payrollSum).toBe(600000);
  });

  it('차이 1원 이상이면 warning JOURNAL_DIFF 를 반환한다', () => {
    const payrolls = [{ deduction: 600000 }];
    const journalEntries = [
      {
        lines: [
          { account_code: '254', debit: 0, credit: 600001 }, // 1원 차이
        ],
      },
    ];
    const warning = journalCrosscheck(payrolls, journalEntries);
    expect(warning).toBe('JOURNAL_DIFF');

    const detail = journalCrosscheckDetailed(payrolls, journalEntries);
    expect(detail?.warning).toBe('JOURNAL_DIFF');
    expect(detail?.warnings).toContain('JOURNAL_DIFF');
    expect(detail?.diff).toBe(1);
  });

  it('여러 전표 및 차변 반제(역분개)가 반영된 254 계정 순액을 올바르게 계산한다', () => {
    const payrolls = [
      { annual: { totalDeduction: 1000000 } }, // 연간 집계 객체 입력
    ];
    const journalEntries = [
      {
        lines: [
          { account_code: '254', credit: 700000, debit: 0 },
        ],
      },
      {
        lines: [
          { account_code: '254', credit: 400000, debit: 0 },
          { account_code: '254', credit: 0, debit: 100000 }, // 10만원 반제
        ],
      },
    ];
    // 700,000 + (400,000 - 100,000) = 1,000,000
    const warning = journalCrosscheck(payrolls, journalEntries);
    expect(warning).toBeNull();
  });

  it('숫자 형태의 직접 합계 입력도 지원한다', () => {
    expect(journalCrosscheck(500000, 500000)).toBeNull();
    expect(journalCrosscheck(500000, 505000)).toBe('JOURNAL_DIFF');
  });
});
