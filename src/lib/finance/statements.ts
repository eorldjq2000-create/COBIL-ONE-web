import { ACCOUNT_CHART, ChartAccount, findAccount, AccountCategory } from './accountChart';

export interface StatementEntryLine {
  account_code: string;
  account_name?: string | null;
  debit: number;
  credit: number;
}

export interface StatementRawEntry {
  id?: string;
  date: string;
  status?: string | null;
  lines?: StatementEntryLine[] | null;
  branch_uid?: unknown;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  category: AccountCategory | '미분류';
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingBalance: number;
}

export interface TrialBalanceTotals {
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface StatementWarnings {
  unknownAccounts: string[];
  skippedNoLines: number;
}

export interface TrialBalanceResult {
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotals;
  balanced: boolean;
  warnings: StatementWarnings;
}

export interface StatementItem {
  code: string;
  name: string;
  amount: number;
  category?: string;
}

export interface IncomeStatementResult {
  revenues: StatementItem[];
  expenses: StatementItem[];
  totalRevenue: number;
  totalExpense: number;
  netIncome: number;
}

export interface BalanceSheetResult {
  assets: StatementItem[];
  liabilities: StatementItem[];
  equity: StatementItem[];
  retainedEarnings: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  balanced: boolean;
}

export function buildTrialBalance(
  entries: StatementRawEntry[],
  from: string,
  to: string,
  chart: ChartAccount[] = ACCOUNT_CHART
): TrialBalanceResult {
  let skippedNoLines = 0;
  const unknownAccountsSet = new Set<string>();
  const accountMap = new Map<string, {
    code: string; name: string; category: AccountCategory | '미분류';
    openingDebit: number; openingCredit: number; periodDebit: number; periodCredit: number;
  }>();

  for (const entry of entries) {
    const st = entry.status ? String(entry.status).toUpperCase() : 'POSTED';
    if (st === 'DRAFT' || st === 'REJECTED' || (st !== 'POSTED' && st !== 'APPROVED')) continue;
    if (!entry.lines || !Array.isArray(entry.lines) || entry.lines.length === 0) {
      skippedNoLines++;
      continue;
    }
    if (entry.date > to) continue;
    const isOpening = entry.date < from;
    const isPeriod = entry.date >= from && entry.date <= to;
    if (!isOpening && !isPeriod) continue;

    for (const line of entry.lines) {
      const code = String(line.account_code || '').trim();
      if (!code) continue;
      const chartAcc = chart.find((a) => a.code === code) || findAccount(code);
      if (!chartAcc) unknownAccountsSet.add(code);

      let rec = accountMap.get(code);
      if (!rec) {
        rec = {
          code, name: chartAcc?.name || line.account_name || `계정(${code})`,
          category: chartAcc?.category || '미분류',
          openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0,
        };
        accountMap.set(code, rec);
      }
      const debit = Math.round(Number(line.debit) || 0);
      const credit = Math.round(Number(line.credit) || 0);
      if (isOpening) {
        rec.openingDebit += debit; rec.openingCredit += credit;
      } else {
        rec.periodDebit += debit; rec.periodCredit += credit;
      }
    }
  }

  const rows: TrialBalanceRow[] = Array.from(accountMap.values())
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
    .map((acc) => {
      let closingBalance = 0;
      if (acc.category === '자산' || acc.category === '비용') {
        closingBalance = (acc.openingDebit + acc.periodDebit) - (acc.openingCredit + acc.periodCredit);
      } else {
        closingBalance = (acc.openingCredit + acc.periodCredit) - (acc.openingDebit + acc.periodDebit);
      }
      return { ...acc, closingBalance };
    });

  const totals: TrialBalanceTotals = rows.reduce((acc, row) => {
    acc.openingDebit += row.openingDebit; acc.openingCredit += row.openingCredit;
    acc.periodDebit += row.periodDebit; acc.periodCredit += row.periodCredit;
    acc.closingDebit += row.openingDebit + row.periodDebit;
    acc.closingCredit += row.openingCredit + row.periodCredit;
    return acc;
  }, { openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0, closingDebit: 0, closingCredit: 0 });

  const balanced = totals.closingDebit === totals.closingCredit && totals.periodDebit === totals.periodCredit;
  return {
    rows, totals, balanced,
    warnings: { unknownAccounts: Array.from(unknownAccountsSet).sort(), skippedNoLines },
  };
}

export function buildIncomeStatement(
  tb: TrialBalanceResult | { rows: TrialBalanceRow[] } | TrialBalanceRow[]
): IncomeStatementResult {
  const rows = Array.isArray(tb) ? tb : tb.rows;
  const revenues = rows
    .filter((r) => r.category === '수익' && (r.periodDebit !== 0 || r.periodCredit !== 0))
    .map((r) => ({ code: r.code, name: r.name, amount: r.periodCredit - r.periodDebit, category: r.category }));
  const expenses = rows
    .filter((r) => r.category === '비용' && (r.periodDebit !== 0 || r.periodCredit !== 0))
    .map((r) => ({ code: r.code, name: r.name, amount: r.periodDebit - r.periodCredit, category: r.category }));
  const totalRevenue = revenues.reduce((sum, item) => sum + item.amount, 0);
  const totalExpense = expenses.reduce((sum, item) => sum + item.amount, 0);
  return { revenues, expenses, totalRevenue, totalExpense, netIncome: totalRevenue - totalExpense };
}

export function buildBalanceSheet(
  tb: TrialBalanceResult | { rows: TrialBalanceRow[] } | TrialBalanceRow[]
): BalanceSheetResult {
  const rows = Array.isArray(tb) ? tb : tb.rows;
  const toCum = (r: TrialBalanceRow) => ({ debit: r.openingDebit + r.periodDebit, credit: r.openingCredit + r.periodCredit });
  const assets = rows.filter((r) => r.category === '자산')
    .map((r) => ({ code: r.code, name: r.name, amount: toCum(r).debit - toCum(r).credit, category: r.category }))
    .filter((item) => item.amount !== 0);
  const liabilities = rows.filter((r) => r.category === '부채')
    .map((r) => ({ code: r.code, name: r.name, amount: toCum(r).credit - toCum(r).debit, category: r.category }))
    .filter((item) => item.amount !== 0);
  const equity = rows.filter((r) => r.category === '자본')
    .map((r) => ({ code: r.code, name: r.name, amount: toCum(r).credit - toCum(r).debit, category: r.category }))
    .filter((item) => item.amount !== 0);

  const cumRev = rows.filter((r) => r.category === '수익').reduce((sum, r) => sum + (toCum(r).credit - toCum(r).debit), 0);
  const cumExp = rows.filter((r) => r.category === '비용').reduce((sum, r) => sum + (toCum(r).debit - toCum(r).credit), 0);
  const retainedEarnings = cumRev - cumExp;
  const totalAssets = assets.reduce((sum, item) => sum + item.amount, 0);
  const totalLiabilities = liabilities.reduce((sum, item) => sum + item.amount, 0);
  const totalEquity = equity.reduce((sum, item) => sum + item.amount, 0) + retainedEarnings;
  return {
    assets, liabilities, equity, retainedEarnings, totalAssets,
    totalLiabilities, totalEquity, totalLiabilitiesAndEquity: totalLiabilities + totalEquity,
    balanced: totalAssets === (totalLiabilities + totalEquity),
  };
}
