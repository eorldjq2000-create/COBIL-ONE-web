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

export interface BuildClosingEntryOptions {
  year: number;
  endDate: string;
  uid?: string | null;
}

export interface BuiltClosingEntryResult {
  entry: JournalEntry & { lines: JournalLine[] };
  netIncome: number;
  totalRevenue: number;
  totalExpense: number;
  revenues: Array<{ code: string; name: string; amount: number }>;
  expenses: Array<{ code: string; name: string; amount: number }>;
}

/**
 * 손익대체전표 빌더 (순수 함수)
 * - ACCOUNT_CHART category 기반으로 '수익', '비용' 계정을 판별합니다.
 * - 수익 및 비용 잔액을 0으로 만들고 차액을 375(이월이익잉여금) 계정으로 대체합니다.
 */
export function buildClosingEntry(
  tb: TrialBalanceResult | { rows: TrialBalanceRow[] },
  options: BuildClosingEntryOptions
): BuiltClosingEntryResult {
  const { year, endDate, uid } = options;
  const rows = 'rows' in tb ? tb.rows : [];

  const revenues: Array<{ code: string; name: string; amount: number }> = [];
  const expenses: Array<{ code: string; name: string; amount: number }> = [];
  const lines: JournalLine[] = [];

  for (const row of rows) {
    if (row.category === '수익') {
      const net = row.periodCredit - row.periodDebit;
      if (net !== 0) {
        revenues.push({ code: row.code, name: row.name, amount: net });
        lines.push({
          account_code: row.code,
          account_name: row.name,
          debit: net > 0 ? net : 0,
          credit: net < 0 ? Math.abs(net) : 0,
          memo: `[손익대체] ${row.name} 마감`,
        });
      }
    } else if (row.category === '비용') {
      const net = row.periodDebit - row.periodCredit;
      if (net !== 0) {
        expenses.push({ code: row.code, name: row.name, amount: net });
        lines.push({
          account_code: row.code,
          account_name: row.name,
          debit: net < 0 ? Math.abs(net) : 0,
          credit: net > 0 ? net : 0,
          memo: `[손익대체] ${row.name} 마감`,
        });
      }
    }
  }

  const totalRevenue = revenues.reduce((sum, r) => sum + r.amount, 0);
  const totalExpense = expenses.reduce((sum, e) => sum + e.amount, 0);
  const netIncome = totalRevenue - totalExpense;

  if (netIncome > 0) {
    // 당기순이익 -> 375 대변 대체
    lines.push({
      account_code: '375',
      account_name: '이월이익잉여금',
      debit: 0,
      credit: netIncome,
      memo: `[연말결산] ${year}회계연도 당기순이익 대체`,
    });
  } else if (netIncome < 0) {
    // 당기순손실 -> 375 차변 대체
    lines.push({
      account_code: '375',
      account_name: '이월이익잉여금',
      debit: Math.abs(netIncome),
      credit: 0,
      memo: `[연말결산] ${year}회계연도 당기순손실 대체`,
    });
  }

  const totalDebit = lines.reduce((sum, l) => sum + (l.debit || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (l.credit || 0), 0);

  if (totalDebit !== totalCredit) {
    throw new Error(
      `손익대체 분개 대차 불일치: 차변(${totalDebit}) != 대변(${totalCredit})`
    );
  }

  const candidate = {
    date: endDate,
    entry_date: endDate,
    type: 'MANUAL' as const,
    status: 'POSTED' as const,
    source: 'YEAR_CLOSE',
    category: '결산',
    description: `[연말결산] ${year}회계연도 손익대체전표`,
    total_amount: totalDebit,
    lines,
    created_by: uid || null,
  };

  const parsed = JournalEntrySchema.parse(candidate);
  assertBalanced(parsed);

  return {
    entry: { ...parsed, lines: parsed.lines ?? [] },
    netIncome,
    totalRevenue,
    totalExpense,
    revenues,
    expenses,
  };
}
