import ExcelJS from "exceljs";

export async function createMockExcelFile(rows: Record<string, unknown>[], filename = "test.xlsx"): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Sheet1");
  if (rows.length > 0) {
    const allKeys: string[] = Array.from(
      rows.reduce((set: Set<string>, row) => {
        Object.keys(row).forEach((k) => set.add(k));
        return set;
      }, new Set<string>())
    );
    worksheet.addRow(allKeys);
    rows.forEach((row) => {
      worksheet.addRow(allKeys.map((k) => (row[k] !== undefined ? (row[k] as string | number) : "")));
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer as unknown as BlobPart], filename, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function createMockExcelFileWithSheets(sheetCount: number, filename = "test.xlsx"): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  for (let i = 0; i < sheetCount; i++) {
    const worksheet = workbook.addWorksheet(`Sheet${i + 1}`);
    worksheet.addRow(["자재명"]);
    worksheet.addRow([`자재_${i}`]);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer as unknown as BlobPart], filename, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
