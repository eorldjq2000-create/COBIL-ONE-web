import { describe, it, expect } from 'vitest';
import {
  resolveFiscalYearStartMonth,
  getFiscalYearRange,
  getFiscalYearTrialBalance,
  buildClosingEntry,
} from './index';
import { type StatementRawEntry } from '@/lib/finance/statements';

describe('FYC-1: Fiscal Year Close - Range & Closing Entries', () => {
  describe('1. Fiscal Year Start Month & Range (KST Boundaries)', () => {
    it('회계연도 시작월이 미설정 시 기본값 1(1월)을 반환한다', () => {
      expect(resolveFiscalYearStartMonth(null, null)).toBe(1);
      expect(resolveFiscalYearStartMonth({}, {})).toBe(1);
      expect(resolveFiscalYearStartMonth({ fiscal_year_start_month: 4 }, null)).toBe(4);
      expect(resolveFiscalYearStartMonth(null, { fiscal_year_start_month: 7 })).toBe(7);
      expect(resolveFiscalYearStartMonth({ fiscal_year_start_month: 13 }, null)).toBe(1);
    });

    it('1월 시작 2026 회계연도의 시작일, 종료일, 12개월 목록을 정확히 계산한다', () => {
      const range = getFiscalYearRange(2026, 1);
      expect(range.startDate).toBe('2026-01-01');
      expect(range.endDate).toBe('2026-12-31');
      expect(range.nextYearStartDate).toBe('2027-01-01');
      expect(range.months).toHaveLength(12);
      expect(range.months[0]).toBe('2026-01');
      expect(range.months[11]).toBe('2026-12');
    });

    it('비 1월 시작(예: 4월 시작) 회계연도의 연도 경계와 12개월을 올바르게 계산한다', () => {
      const range = getFiscalYearRange(2026, 4);
      expect(range.startDate).toBe('2026-04-01');
      expect(range.endDate).toBe('2027-03-31');
      expect(range.nextYearStartDate).toBe('2027-04-01');
      expect(range.months[0]).toBe('2026-04');
      expect(range.months[11]).toBe('2027-03');
    });
  });

  describe('2. Closing Entries (손익대체: 수익·비용 0화 및 375 이익잉여금 대체)', () => {
    it('당기순이익 발생 시 수익 차변, 비용 대변, 375 대변으로 대차가 정확히 일치한다', () => {
      const entries: StatementRawEntry[] = [
        {
          id: 'e1',
          date: '2026-03-01',
          status: 'POSTED',
          lines: [
            { account_code: '101', debit: 1000000, credit: 0 },
            { account_code: '401', debit: 0, credit: 1000000 },
          ],
        },
        {
          id: 'e2',
          date: '2026-05-01',
          status: 'POSTED',
          lines: [
            { account_code: '801', debit: 400000, credit: 0 },
            { account_code: '101', debit: 0, credit: 400000 },
          ],
        },
      ];

      const range = getFiscalYearRange(2026, 1);
      const tb = getFiscalYearTrialBalance(entries, range);
      const res = buildClosingEntry(tb, { year: 2026, endDate: range.endDate, uid: 'u1' });

      expect(res.netIncome).toBe(600000);
      expect(res.entry.lines).toHaveLength(3);

      const revLine = res.entry.lines.find((l) => l.account_code === '401');
      expect(revLine?.debit).toBe(1000000);
      expect(revLine?.credit).toBe(0);

      const expLine = res.entry.lines.find((l) => l.account_code === '801');
      expect(expLine?.debit).toBe(0);
      expect(expLine?.credit).toBe(400000);

      const retLine = res.entry.lines.find((l) => l.account_code === '375');
      expect(retLine?.debit).toBe(0);
      expect(retLine?.credit).toBe(600000);

      const sumDeb = res.entry.lines.reduce((s, l) => s + l.debit, 0);
      const sumCrd = res.entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(sumDeb).toBe(sumCrd);
      expect(res.entry.total_amount).toBe(sumDeb);
    });

    it('당기순손실 발생 시 375 차변으로 손실이 대체된다', () => {
      const entries: StatementRawEntry[] = [
        {
          id: 'e1',
          date: '2026-02-01',
          status: 'POSTED',
          lines: [
            { account_code: '101', debit: 300000, credit: 0 },
            { account_code: '401', debit: 0, credit: 300000 },
          ],
        },
        {
          id: 'e2',
          date: '2026-06-01',
          status: 'POSTED',
          lines: [
            { account_code: '801', debit: 500000, credit: 0 },
            { account_code: '101', debit: 0, credit: 500000 },
          ],
        },
      ];

      const range = getFiscalYearRange(2026, 1);
      const tb = getFiscalYearTrialBalance(entries, range);
      const res = buildClosingEntry(tb, { year: 2026, endDate: range.endDate });

      expect(res.netIncome).toBe(-200000);

      const retLine = res.entry.lines.find((l) => l.account_code === '375');
      expect(retLine?.debit).toBe(200000);
      expect(retLine?.credit).toBe(0);

      const sumDeb = res.entry.lines.reduce((s, l) => s + l.debit, 0);
      const sumCrd = res.entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(sumDeb).toBe(sumCrd);
    });
  });
});
