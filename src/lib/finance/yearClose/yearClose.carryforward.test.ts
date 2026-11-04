import { describe, it, expect } from 'vitest';
import {
  getFiscalYearRange,
  getFiscalYearTrialBalance,
  buildClosingEntry,
  buildCarryforwardEntry,
  evaluateYearCloseChecklist,
  FiscalYearUnbalancedError,
} from './index';
import { type StatementRawEntry } from '@/lib/finance/statements';

describe('FYC-1: Fiscal Year Close - Carryforward & Checklist', () => {
  describe('3. Carryforward (기수 이월 & 차대 불일치 거부 SEC12 #11)', () => {
    it('결산 후 자산·부채·자본 잔액이 다음 연도 1/1 기초잔액 전표로 정확히 이월된다', () => {
      const entries: StatementRawEntry[] = [
        {
          id: 'e1',
          date: '2026-01-10',
          status: 'POSTED',
          lines: [
            { account_code: '101', debit: 1000000, credit: 0 },
            { account_code: '331', debit: 0, credit: 1000000 },
          ],
        },
        {
          id: 'e2',
          date: '2026-04-10',
          status: 'POSTED',
          lines: [
            { account_code: '101', debit: 500000, credit: 0 },
            { account_code: '401', debit: 0, credit: 500000 },
          ],
        },
      ];

      const range = getFiscalYearRange(2026, 1);
      const tb = getFiscalYearTrialBalance(entries, range);
      const closing = buildClosingEntry(tb, { year: 2026, endDate: range.endDate });

      const cf = buildCarryforwardEntry(tb, {
        nextYearStartDate: range.nextYearStartDate,
        netIncome: closing.netIncome,
      });

      expect(cf.entry.date).toBe('2027-01-01');
      expect(cf.totalDebit).toBe(1500000);
      expect(cf.totalCredit).toBe(1500000);

      const cashLine = cf.lines.find((l) => l.account_code === '101');
      const capLine = cf.lines.find((l) => l.account_code === '331');
      const retLine = cf.lines.find((l) => l.account_code === '375');

      expect(cashLine?.debit).toBe(1500000);
      expect(capLine?.credit).toBe(1000000);
      expect(retLine?.credit).toBe(500000);
    });

    it('차대 불일치 발생 시 자동 흡수하지 않고 FiscalYearUnbalancedError를 던진다 (SEC12 #11)', () => {
      const fakeTb = {
        rows: [
          {
            code: '101',
            name: '현금',
            category: '자산' as const,
            openingDebit: 0,
            openingCredit: 0,
            periodDebit: 100000,
            periodCredit: 0,
            closingBalance: 100000,
          },
          {
            code: '331',
            name: '자본금',
            category: '자본' as const,
            openingDebit: 0,
            openingCredit: 0,
            periodDebit: 0,
            periodCredit: 80000,
            closingBalance: 80000,
          },
        ],
      };

      expect(() => {
        buildCarryforwardEntry(fakeTb, { nextYearStartDate: '2027-01-01', netIncome: 0 });
      }).toThrow(FiscalYearUnbalancedError);
    });
  });

  describe('4. Checklist Evaluation', () => {
    const range = getFiscalYearRange(2026, 1);

    it('미승인 전표나 미마감 월이 있으면 can_start가 false이고 blockers에 명시된다', () => {
      const entries: StatementRawEntry[] = [
        {
          id: 'draft_1',
          date: '2026-05-10',
          status: 'DRAFT',
          lines: [{ account_code: '101', debit: 100, credit: 0 }],
        },
      ];
      const lockedMonths: Record<string, boolean> = {
        '2026-01': true,
      };
      const tb = getFiscalYearTrialBalance([], range);

      const checklist = evaluateYearCloseChecklist({
        entries,
        lockedMonths,
        range,
        tb,
      });

      expect(checklist.can_start).toBe(false);
      expect(checklist.unapproved_entries_count).toBe(1);
      expect(checklist.unapproved_entry_ids).toContain('draft_1');
      expect(checklist.unlocked_months.length).toBe(11);
      expect(checklist.blockers.some((b) => b.includes('미승인'))).toBe(true);
      expect(checklist.blockers.some((b) => b.includes('마감되지 않은 월'))).toBe(true);
    });

    it('모든 조건 충족 시 can_start가 true가 되며, 가지급금은 warning으로 분류된다', () => {
      const entries: StatementRawEntry[] = [
        {
          id: 'post_1',
          date: '2026-02-01',
          status: 'POSTED',
          lines: [
            { account_code: '120', debit: 50000, credit: 0 },
            { account_code: '101', debit: 0, credit: 50000 },
          ],
        },
      ];
      const lockedMonths: Record<string, boolean> = {};
      range.months.forEach((m) => {
        lockedMonths[m] = true;
      });
      const tb = getFiscalYearTrialBalance(entries, range);

      const checklist = evaluateYearCloseChecklist({
        entries,
        lockedMonths,
        range,
        tb,
      });

      expect(checklist.unapproved_entries_count).toBe(0);
      expect(checklist.unlocked_months).toHaveLength(0);
      expect(checklist.is_trial_balance_balanced).toBe(true);
      expect(checklist.can_start).toBe(true);
      expect(checklist.suspense_warnings).toHaveLength(1);
      expect(checklist.suspense_warnings[0].account_code).toBe('120');
    });
  });
});
