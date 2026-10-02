import { toast } from 'sonner';
import { loadExcelJsEngine } from './excelEngine';

export const downloadExcelTemplate = async (
  folderType: 'GENERAL' | 'CONSUMABLE' = 'GENERAL'
) => {
  try {
    const ExcelJS = await loadExcelJsEngine('excel-load');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('업로드양식');

    const headerNames = ['자재명', '바코드(SKU)', '규격', '품목구분', '보관위치'];
    if (folderType === 'CONSUMABLE') {
      headerNames.push('유통기한');
    }
    headerNames.push('수량', '단위', '포장단위', '입수량', '안전재고', '단가');

    const headerRow = worksheet.addRow(headerNames);
    headerRow.eachCell((cell: { fill: unknown; font: unknown; alignment: unknown }) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const exampleRow = folderType === 'CONSUMABLE'
      ? ['예시소모품A', 'SKU-001', '500ml', '소모품', 'A-01', '2027-12-31', 50, '병', 'BOX', 20, 5, 3000]
      : ['예시자재A', 'SKU-001', '10x20mm', '원자재', 'A-01', 100, '개', 'BOX', 50, 10, 1500];
    worksheet.addRow(exampleRow);

    const cols = [
      { width: 20 },
      { width: 16 },
      { width: 14 },
      { width: 14 },
      { width: 14 },
    ];
    if (folderType === 'CONSUMABLE') {
      cols.push({ width: 15 });
    }
    cols.push(
      { width: 10 },
      { width: 10 },
      { width: 12 },
      { width: 10 },
      { width: 12 },
      { width: 14 }
    );
    worksheet.columns = cols;

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    const typeStr = folderType === 'CONSUMABLE' ? '소모품' : '일반자재';
    anchor.download = `${typeStr}_업로드양식.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Excel Template Error:', error);
    toast.error('양식 다운로드 중 오류가 발생했습니다.');
  }
};
