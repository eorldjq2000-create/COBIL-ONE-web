import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';
import { VatLedgerResult, VatLedgerRow } from './vatLedgerRows';

interface ExcelCellRow {
  values: unknown[];
}

interface ExcelWorksheet {
  addRow: (values: unknown[]) => ExcelCellRow;
  columns?: { width: number }[];
}

interface ExcelWorkbook {
  addWorksheet: (name: string) => ExcelWorksheet;
}

function appendInvoiceSheet(sheet: ExcelWorksheet, title: string, rows: VatLedgerRow[], count: number, sup: number, tax: number, tot: number) {
  sheet.addRow([title]);
  sheet.addRow(['일자', '거래처', '공급가액', '세액', '합계', '승인번호', '상태']);

  rows.forEach((r) => {
    sheet.addRow([
      safeCell(r.date),
      safeCell(r.client),
      Number(r.supply_amount),
      Number(r.tax_amount),
      Number(r.total_amount),
      safeCell(r.app_no),
      safeCell(r.statusText),
    ]);
  });

  sheet.addRow([
    '합계',
    `${count}건`,
    Number(sup),
    Number(tax),
    Number(tot),
    '',
    '',
  ]);
}

export async function exportVatLedgerExcel(ledger: VatLedgerResult): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('export-vat-ledger-excel');
  if (!ExcelJS) return;

  const workbook: ExcelWorkbook = new ExcelJS.Workbook();

  // 1. 요약 시트
  const summarySheet = workbook.addWorksheet('요약');
  summarySheet.addRow([`매입매출장 요약 (${ledger.from} ~ ${ledger.to})`]);
  summarySheet.addRow(['구분', '건수', '공급가액', '세액', '합계금액']);
  summarySheet.addRow([
    '매출',
    Number(ledger.sales.totals.count),
    Number(ledger.sales.totals.supply_amount),
    Number(ledger.sales.totals.tax_amount),
    Number(ledger.sales.totals.total_amount),
  ]);
  summarySheet.addRow([
    '매입',
    Number(ledger.purchases.totals.count),
    Number(ledger.purchases.totals.supply_amount),
    Number(ledger.purchases.totals.tax_amount),
    Number(ledger.purchases.totals.total_amount),
  ]);
  summarySheet.addRow([
    '차감납부(환급)세액',
    '-',
    '-',
    Number(ledger.overallTotals.netVatPayable),
    '-',
  ]);

  // 2. 매출 시트
  const salesSheet = workbook.addWorksheet('매출');
  appendInvoiceSheet(
    salesSheet,
    `매출세금계산서 대장 (${ledger.from} ~ ${ledger.to})`,
    ledger.sales.rows,
    ledger.sales.totals.count,
    ledger.sales.totals.supply_amount,
    ledger.sales.totals.tax_amount,
    ledger.sales.totals.total_amount
  );

  // 3. 매입 시트
  const purchaseSheet = workbook.addWorksheet('매입');
  appendInvoiceSheet(
    purchaseSheet,
    `매입세금계산서 대장 (${ledger.from} ~ ${ledger.to})`,
    ledger.purchases.rows,
    ledger.purchases.totals.count,
    ledger.purchases.totals.supply_amount,
    ledger.purchases.totals.tax_amount,
    ledger.purchases.totals.total_amount
  );

  const filename = `매입매출장_${ledger.from}_${ledger.to}.xlsx`;
  await downloadWorkbook(workbook, filename);
}
