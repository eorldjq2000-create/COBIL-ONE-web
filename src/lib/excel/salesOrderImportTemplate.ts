import { loadExcelJsEngine } from './excelEngine';
import { toast } from 'sonner';

export const SALES_ORDER_IMPORT_HEADERS = [
  '주문키',
  '거래처명',
  '납기일',
  '품목명',
  '규격',
  '수량',
  '단가',
  '메모',
] as const;

export async function downloadSalesOrderImportTemplate(): Promise<void> {
  try {
    const ExcelJS = await loadExcelJsEngine('excel-load-so-tpl');
    if (!ExcelJS) return;
    const workbook = new ExcelJS.Workbook();
    const sheetName = '수주_가져오기_양식';
    const worksheet = workbook.addWorksheet(sheetName);

    const headerRow = worksheet.addRow([...SALES_ORDER_IMPORT_HEADERS]);
    headerRow.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const exampleRows = [
      ['ORD-2026-001', '(주)대한상사', '2026-10-25', '기어박스 A형', 'GB-100', 10, 120000, '안전 포장 필수'],
      ['ORD-2026-001', '(주)대한상사', '2026-10-25', '고무 패킹', 'RP-15', 50, 2500, ''],
    ];
    worksheet.addRows(exampleRows);

    worksheet.columns = [
      { width: 16 },
      { width: 18 },
      { width: 14 },
      { width: 20 },
      { width: 14 },
      { width: 10 },
      { width: 12 },
      { width: 24 },
    ];

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sheetName}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    toast.error('업로드 양식 다운로드 실패');
  }
}
