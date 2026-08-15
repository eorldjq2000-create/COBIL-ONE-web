import { toast } from "sonner";
import { loadExcelJsEngine } from "./excelEngine";

export const downloadExcelTemplate = async (folderType: "GENERAL" | "CONSUMABLE" = "GENERAL") => {
  try {
    const ExcelJS = await loadExcelJsEngine("excel-load");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("업로드양식");

    const headerNames = ['자재명', '바코드(SKU)'];
    if (folderType === "CONSUMABLE") headerNames.push('유통기한');
    headerNames.push('상태', '수량', '단위', '안전재고', '단가');

    const headerRow = worksheet.addRow(headerNames);
    headerRow.eachCell((cell: any) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
      cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const cols = [{ width: 25 }, { width: 15 }];
    if (folderType === "CONSUMABLE") cols.push({ width: 15 });
    cols.push({ width: 10 }, { width: 10 }, { width: 10 }, { width: 15 }, { width: 15 });
    worksheet.columns = cols;

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const typeStr = folderType === "CONSUMABLE" ? "소모품" : "일반자재";
    anchor.download = `${typeStr}_업로드양식.xlsx`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Excel Template Error:", error);
    toast.error("양식 다운로드 중 오류가 발생했습니다.");
  }
};
