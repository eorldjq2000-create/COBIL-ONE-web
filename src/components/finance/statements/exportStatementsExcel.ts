import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';
import { FinancialStatementsData } from '@/hooks/finance/useFinancialStatements';
import { MonthlyPnlResult } from '@/lib/finance/monthlyPnl';

export type StatementTab = 'trial-balance' | 'income-statement' | 'balance-sheet' | 'monthly-pnl';

interface ExcelCellRow {
  values: (string | number)[];
}

interface ExcelWorksheet {
  addRow: (values: (string | number)[]) => ExcelCellRow;
  columns?: { width: number }[];
}

interface ExcelWorkbook {
  addWorksheet: (name: string) => ExcelWorksheet;
}

export async function exportStatementsExcel(
  tab: StatementTab,
  data: FinancialStatementsData,
  from: string,
  to: string,
  monthly?: MonthlyPnlResult | null
): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('export-statements-excel');
  if (!ExcelJS) return;

  const workbook: ExcelWorkbook = new ExcelJS.Workbook();

  if (tab === 'trial-balance') {
    const sheet = workbook.addWorksheet('합계잔액시산표');
    sheet.addRow([`합계잔액시산표 (${from} ~ ${to})`]);
    sheet.addRow(['계정코드', '계정명', '구분', '이월 차변', '이월 대변', '당기 차변', '당기 대변', '잔액']);

    data.trialBalance.rows.forEach((r) => {
      sheet.addRow([
        String(r.code),
        String(r.name),
        String(r.category),
        Number(r.openingDebit),
        Number(r.openingCredit),
        Number(r.periodDebit),
        Number(r.periodCredit),
        Number(r.closingBalance),
      ]);
    });

    const tot = data.trialBalance.totals;
    sheet.addRow([
      '합계',
      '',
      '',
      Number(tot.openingDebit),
      Number(tot.openingCredit),
      Number(tot.periodDebit),
      Number(tot.periodCredit),
      Number(tot.closingDebit - tot.closingCredit),
    ]);
  } else if (tab === 'income-statement') {
    const sheet = workbook.addWorksheet('손익계산서');
    sheet.addRow([`손익계산서 (${from} ~ ${to})`]);
    sheet.addRow(['구분', '계정코드', '계정명', '금액(원)']);

    data.incomeStatement.revenues.forEach((r) => {
      sheet.addRow(['수익', String(r.code), String(r.name), Number(r.amount)]);
    });
    sheet.addRow(['수익 총계', '', '', Number(data.incomeStatement.totalRevenue)]);

    data.incomeStatement.expenses.forEach((e) => {
      sheet.addRow(['비용', String(e.code), String(e.name), Number(e.amount)]);
    });
    sheet.addRow(['비용 총계', '', '', Number(data.incomeStatement.totalExpense)]);
    sheet.addRow(['당기순이익', '', '', Number(data.incomeStatement.netIncome)]);
  } else if (tab === 'balance-sheet') {
    const sheet = workbook.addWorksheet('재무상태표');
    sheet.addRow([`재무상태표 (${to} 기준)`]);
    sheet.addRow(['구분', '계정코드', '계정명', '금액(원)']);

    data.balanceSheet.assets.forEach((a) => {
      sheet.addRow(['자산', String(a.code), String(a.name), Number(a.amount)]);
    });
    sheet.addRow(['자산 총계', '', '', Number(data.balanceSheet.totalAssets)]);

    data.balanceSheet.liabilities.forEach((l) => {
      sheet.addRow(['부채', String(l.code), String(l.name), Number(l.amount)]);
    });
    sheet.addRow(['부채 총계', '', '', Number(data.balanceSheet.totalLiabilities)]);

    data.balanceSheet.equity.forEach((eq) => {
      sheet.addRow(['자본', String(eq.code), String(eq.name), Number(eq.amount)]);
    });
    sheet.addRow(['자본', 'NET_INCOME', '당기순이익(미처분)', Number(data.balanceSheet.retainedEarnings)]);
    sheet.addRow(['자본 총계', '', '', Number(data.balanceSheet.totalEquity)]);
    sheet.addRow(['부채 및 자본 총계', '', '', Number(data.balanceSheet.totalLiabilitiesAndEquity)]);
  } else if (tab === 'monthly-pnl' && monthly) {
    const sheet = workbook.addWorksheet('월별손익');
    sheet.addRow([`월별 손익 (${from} ~ ${to})`]);
    sheet.addRow(['월', '수익 (매출)', '비용', '당기순손익']);

    monthly.rows.forEach((r) => {
      sheet.addRow([
        safeCell(r.month) as string,
        Number(r.revenue),
        Number(r.expense),
        Number(r.netIncome),
      ]);
    });

    sheet.addRow([
      '합계',
      Number(monthly.totals.revenue),
      Number(monthly.totals.expense),
      Number(monthly.totals.netIncome),
    ]);
  }

  const fileName = `재무제표_${tab}_${from}_${to}.xlsx`;
  await downloadWorkbook(workbook, fileName);
}
