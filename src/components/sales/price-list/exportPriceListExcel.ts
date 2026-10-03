import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';
import type { ClientPriceRow } from '@/hooks/sales/useClientPriceList';

const FILE_NAME_FORBIDDEN = /[\\/:*?"<>|]/g;

// 서버 GET 으로 받은 값을 그대로 쓰고, 모든 문자열 셀은 safeCell 로 감싼다(수식 주입 방어).
export async function exportPriceListExcel(clientName: string, clientId: string, rows: ClientPriceRow[]): Promise<void> {
  const ExcelJS = await loadExcelJsEngine();
  if (!ExcelJS) return;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('단가표');
  sheet.addRow(['거래처ID', '거래처명', '품목코드', '품목명', '단가', '시작일', '종료일', '비고']);
  for (const r of rows) {
    for (const p of r.periods) {
      sheet.addRow([
        safeCell(clientId), safeCell(clientName), safeCell(r.item_key.slice(2)), safeCell(r.item_name),
        Number(p.unit_price), safeCell(p.valid_from), safeCell(p.valid_to || ''), safeCell(p.note || ''),
      ]);
    }
  }
  await downloadWorkbook(workbook, `${(clientName || 'client').replace(FILE_NAME_FORBIDDEN, '_')}_단가표.xlsx`);
}
