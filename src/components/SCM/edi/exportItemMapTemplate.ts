import { loadExcelJsEngine } from '@/lib/excel/excelEngine';
import { downloadWorkbook } from '@/lib/excel/downloadWorkbook';
import { safeCell } from '@/lib/excel/safeCell';
import { toast } from 'sonner';

export const EDI_ITEM_MAP_TEMPLATE_HEADERS = [
  '거래처 품번',
  '우리 품목코드',
  '단위',
] as const;

export async function downloadItemMapTemplate(): Promise<void> {
  try {
    const ExcelJS = await loadExcelJsEngine('excel-load-edi-itemmap');
    if (!ExcelJS) return;

    const workbook = new ExcelJS.Workbook();
    const sheetName = 'EDI_품번대응표_양식';
    const worksheet = workbook.addWorksheet(sheetName);

    const headerRow = worksheet.addRow([...EDI_ITEM_MAP_TEMPLATE_HEADERS]);
    headerRow.eachCell((cell: any) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF4F46E5' }, // indigo-600
      };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const exampleRow = [
      safeCell('PARTNER-SKU-001'),
      safeCell('ITEM-001'),
      safeCell('EA'),
    ];
    worksheet.addRow(exampleRow);

    worksheet.columns = [
      { width: 24 }, // 거래처 품번
      { width: 24 }, // 우리 품목코드
      { width: 14 }, // 단위
    ];

    await downloadWorkbook(workbook, `${sheetName}.xlsx`);
  } catch (err) {
    console.error('[exportItemMapTemplate]', err);
    toast.error('품목 대응표 양식 다운로드 실패');
  }
}
