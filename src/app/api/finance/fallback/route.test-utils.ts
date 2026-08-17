import * as XLSX from 'xlsx';
import { NextRequest } from 'next/server';

export function createMockExcelFile(rows: any[], filename = 'bank.xlsx'): File {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  return new File([buf], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function createRequest(formData: FormData): NextRequest {
  return new NextRequest('http://localhost/api/finance/fallback', {
    method: 'POST',
    body: formData,
  });
}
