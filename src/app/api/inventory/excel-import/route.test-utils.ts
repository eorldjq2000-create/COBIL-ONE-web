import * as XLSX from "xlsx";

export function createMockExcelFile(rows: any[], filename = "test.xlsx") {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new File([buffer], filename, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function createMockExcelFileWithSheets(sheetCount: number, filename = "test.xlsx") {
  const wb = XLSX.utils.book_new();
  for (let i = 0; i < sheetCount; i++) {
    const ws = XLSX.utils.json_to_sheet([{ 자재명: `자재_${i}` }]);
    XLSX.utils.book_append_sheet(wb, ws, `Sheet${i + 1}`);
  }
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new File([buffer], filename, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
