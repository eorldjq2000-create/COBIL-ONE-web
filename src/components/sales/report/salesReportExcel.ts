import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import type { SalesReportResult } from '@/lib/sales/salesReport';

export interface ExportSalesReportOptions {
  from: string;
  to: string;
  report: SalesReportResult;
  labels?: {
    monthSheet?: string;
    monthHeader?: string;
    amountHeader?: string;
    countHeader?: string;
    clientSheet?: string;
    rankHeader?: string;
    clientNameHeader?: string;
    statusSheet?: string;
    statusHeader?: string;
  };
}

export async function exportSalesReportToExcel({
  from,
  to,
  report,
  labels,
}: ExportSalesReportOptions): Promise<void> {
  const ExcelJS = await loadExcelJsEngine('sales-report-export');
  const workbook = new ExcelJS.Workbook();

  // 1. 월별 시트
  const monthSheetName = labels?.monthSheet || '월별 매출';
  const monthWs = workbook.addWorksheet(monthSheetName);
  monthWs.addRow([
    labels?.monthHeader || '년월',
    labels?.amountHeader || '매출액',
    labels?.countHeader || '수주 건수',
  ]);
  report.byMonth.forEach((m) => {
    monthWs.addRow([m.month, m.amount, m.count]);
  });

  // 2. 거래처 상위 시트
  const clientSheetName = labels?.clientSheet || '거래처 상위';
  const clientWs = workbook.addWorksheet(clientSheetName);
  clientWs.addRow([
    labels?.rankHeader || '순위',
    labels?.clientNameHeader || '거래처명',
    labels?.amountHeader || '매출액',
    labels?.countHeader || '수주 건수',
  ]);
  report.topClients.forEach((c, idx) => {
    clientWs.addRow([idx + 1, c.name, c.amount, c.count]);
  });

  // 3. 상태별 시트
  const statusSheetName = labels?.statusSheet || '상태별 건수';
  const statusWs = workbook.addWorksheet(statusSheetName);
  statusWs.addRow([
    labels?.statusHeader || '상태',
    labels?.countHeader || '건수',
  ]);
  Object.entries(report.statusCounts).forEach(([status, count]) => {
    statusWs.addRow([status, count]);
  });

  const fileName = `영업보고서_${from}_${to}.xlsx`;
  await downloadWorkbook(workbook, fileName);
}
