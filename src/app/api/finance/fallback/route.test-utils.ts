import ExcelJS from 'exceljs';
import { NextRequest } from 'next/server';

export async function createMockExcelFile(rows: Record<string, unknown>[], filename = 'bank.xlsx'): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  if (rows.length > 0) {
    const allKeys: string[] = Array.from(
      rows.reduce((set: Set<string>, row) => {
        Object.keys(row).forEach((k) => set.add(k));
        return set;
      }, new Set<string>())
    );
    worksheet.addRow(allKeys);
    rows.forEach((row) => {
      worksheet.addRow(allKeys.map((k) => (row[k] !== undefined ? (row[k] as string | number) : '')));
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer as unknown as BlobPart], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function createRequest(formData: FormData): NextRequest {
  return new NextRequest('http://localhost/api/finance/fallback', {
    method: 'POST',
    body: formData,
  });
}
