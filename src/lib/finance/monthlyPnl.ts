import { buildTrialBalance, buildIncomeStatement, StatementRawEntry } from './statements';

export interface MonthlyPnlRow {
  month: string;
  revenue: number;
  expense: number;
  netIncome: number;
}

export interface MonthlyPnlTotals {
  revenue: number;
  expense: number;
  netIncome: number;
}

export interface MonthlyPnlResult {
  from: string;
  to: string;
  rows: MonthlyPnlRow[];
  totals: MonthlyPnlTotals;
}

function getLastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildMonthlyPnl(
  entries: StatementRawEntry[],
  from: string,
  to: string
): MonthlyPnlResult {
  const startY = Number(from.slice(0, 4));
  const startM = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));

  const rows: MonthlyPnlRow[] = [];
  let curY = startY;
  let curM = startM;

  while (curY < endY || (curY === endY && curM <= endM)) {
    const mm = String(curM).padStart(2, '0');
    const monthKey = `${curY}-${mm}`;

    const rawMonthStart = `${curY}-${mm}-01`;
    const lastDay = getLastDayOfMonth(curY, curM);
    const rawMonthEnd = `${curY}-${mm}-${String(lastDay).padStart(2, '0')}`;

    const mStart = from > rawMonthStart ? from : rawMonthStart;
    const mEnd = to < rawMonthEnd ? to : rawMonthEnd;

    if (mStart <= mEnd) {
      const tb = buildTrialBalance(entries, mStart, mEnd);
      const inc = buildIncomeStatement(tb);
      rows.push({
        month: monthKey,
        revenue: inc.totalRevenue,
        expense: inc.totalExpense,
        netIncome: inc.netIncome,
      });
    }

    curM++;
    if (curM > 12) {
      curM = 1;
      curY++;
    }
  }

  let totalRevenue = 0;
  let totalExpense = 0;
  let totalNetIncome = 0;

  for (const r of rows) {
    totalRevenue += r.revenue;
    totalExpense += r.expense;
    totalNetIncome += r.netIncome;
  }

  return {
    from,
    to,
    rows,
    totals: {
      revenue: totalRevenue,
      expense: totalExpense,
      netIncome: totalNetIncome,
    },
  };
}
