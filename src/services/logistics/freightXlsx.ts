import ExcelJS from 'exceljs';
import { safeCell } from '@/lib/excel/safeCell';
import type { summarizeFreight } from '@/lib/logistics/freightSummary';

export interface FreightXlsxCostItem {
  id: string;
  type: string;
  vendor_name: string | null;
  sheet_id: string | null;
  shipment_id: string | null;
  tracking_number: string | null;
  amount: number | null;
  billed_amount: number | null;
  confirmed: boolean;
  memo: string;
}

export async function buildFreightWorkbook(
  month: string,
  summary: ReturnType<typeof summarizeFreight>,
  costs: FreightXlsxCostItem[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COBIL-ONE';
  workbook.created = new Date();

  // 1. 요약 시트
  const summarySheet = workbook.addWorksheet('요약');
  summarySheet.addRow(['구분', '업체', '건수', '장부 합', '청구 합', '차이', '미확인']);

  for (const r of summary.rows) {
    summarySheet.addRow([
      safeCell(r.type),
      safeCell(r.vendor),
      r.count,
      r.ledger_sum,
      r.billed_sum,
      r.diff,
      r.unconfirmed,
    ]);
  }

  summarySheet.addRow([
    '합계',
    '',
    summary.total.count,
    summary.total.ledger_sum,
    summary.total.billed_sum,
    summary.total.diff,
    summary.total.unconfirmed,
  ]);

  // 2. 상세 시트
  const detailSheet = workbook.addWorksheet('상세');
  detailSheet.addRow([
    '구분',
    '업체',
    '문서 ID',
    '배차표 ID',
    '출하 ID',
    '송장',
    '장부 금액',
    '청구 금액',
    '확인',
    '메모',
  ]);

  const targetCosts = costs.slice(0, 5000);
  for (const c of targetCosts) {
    detailSheet.addRow([
      safeCell(c.type),
      safeCell(c.vendor_name ?? ''),
      safeCell(c.id),
      safeCell(c.sheet_id ?? ''),
      safeCell(c.shipment_id ?? ''),
      safeCell(c.tracking_number ?? ''),
      typeof c.amount === 'number' ? c.amount : '',
      typeof c.billed_amount === 'number' ? c.billed_amount : '',
      c.confirmed ? 'Y' : 'N',
      safeCell(c.memo ?? ''),
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
