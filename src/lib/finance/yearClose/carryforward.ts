import {
  type TrialBalanceResult,
  type TrialBalanceRow,
} from '@/lib/finance/statements';
import {
  JournalEntrySchema,
  assertBalanced,
  type JournalEntry,
  type JournalLine,
} from '@/validators/journalEntry.schema';
import { FiscalYearUnbalancedError } from './types';

export interface BuildCarryforwardEntryOptions {
  nextYearStartDate: string;
  netIncome?: number;
  uid?: string | null;
}

export interface BuiltCarryforwardResult {
  entry: JournalEntry;
  totalDebit: number;
  totalCredit: number;
  lines: JournalLine[];
}

/**
 * 차기 회계연도 기초잔액 이월 전표 빌더 (순수 함수)
 * - 자산, 부채, 자본 계정의 잔액을 다음 연도 1/1 기초잔액 전표로 이월합니다.
 * - SEC12 #11 규격 준수: 차대 불일치 시 자동 흡수 금지 -> 즉시 FiscalYearUnbalancedError를 발생시킵니다.
 */
export function buildCarryforwardEntry(
  tb: TrialBalanceResult | { rows: TrialBalanceRow[] },
  options: BuildCarryforwardEntryOptions
): BuiltCarryforwardResult {
  const { nextYearStartDate, netIncome = 0, uid } = options;
  const rows = 'rows' in tb ? tb.rows : [];

  const accountMap = new Map<string, {
    code: string;
    name: string;
    category: string;
    debit: number;
    credit: number;
  }>();

  for (const row of rows) {
    if (row.category === '자산') {
      const cumDebit = row.openingDebit + row.periodDebit;
      const cumCredit = row.openingCredit + row.periodCredit;
      const net = cumDebit - cumCredit;
      if (net !== 0) {
        accountMap.set(row.code, {
          code: row.code,
          name: row.name,
          category: row.category,
          debit: net > 0 ? net : 0,
          credit: net < 0 ? Math.abs(net) : 0,
        });
      }
    } else if (row.category === '부채' || row.category === '자본') {
      const cumDebit = row.openingDebit + row.periodDebit;
      const cumCredit = row.openingCredit + row.periodCredit;
      const net = cumCredit - cumDebit;
      if (net !== 0) {
        accountMap.set(row.code, {
          code: row.code,
          name: row.name,
          category: row.category,
          debit: net < 0 ? Math.abs(net) : 0,
          credit: net > 0 ? net : 0,
        });
      }
    }
  }

  // pre-closing TB인 경우 당기순이익(netIncome)을 375(이월이익잉여금)에 반영
  if (netIncome !== 0) {
    const existing375 = accountMap.get('375');
    if (existing375) {
      const prevNetCredit = existing375.credit - existing375.debit;
      const newNetCredit = prevNetCredit + netIncome;
      if (newNetCredit >= 0) {
        existing375.debit = 0;
        existing375.credit = newNetCredit;
      } else {
        existing375.debit = Math.abs(newNetCredit);
        existing375.credit = 0;
      }
    } else {
      accountMap.set('375', {
        code: '375',
        name: '이월이익잉여금',
        category: '자본',
        debit: netIncome < 0 ? Math.abs(netIncome) : 0,
        credit: netIncome > 0 ? netIncome : 0,
      });
    }
  }

  const lines: JournalLine[] = Array.from(accountMap.values())
    .filter((a) => a.debit !== 0 || a.credit !== 0)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map((item) => ({
      account_code: item.code,
      account_name: item.name,
      debit: item.debit,
      credit: item.credit,
      memo: `[기초이월] ${nextYearStartDate} ${item.name} 이월`,
    }));

  const totalDebit = lines.reduce((sum, l) => sum + l.debit, 0);
  const totalCredit = lines.reduce((sum, l) => sum + l.credit, 0);

  // 차대 불일치 자동 흡수 금지 (SEC12 #11)
  if (totalDebit !== totalCredit) {
    throw new FiscalYearUnbalancedError(Math.abs(totalDebit - totalCredit));
  }

  const candidate = {
    date: nextYearStartDate,
    entry_date: nextYearStartDate,
    type: 'MANUAL' as const,
    status: 'POSTED' as const,
    source: 'OPENING',
    category: '기초잔액',
    description: `[기초잔액] ${nextYearStartDate} 이월`,
    total_amount: totalDebit,
    lines,
    created_by: uid || null,
  };

  const parsed = JournalEntrySchema.parse(candidate);
  assertBalanced(parsed);

  return {
    entry: parsed,
    totalDebit,
    totalCredit,
    lines,
  };
}
