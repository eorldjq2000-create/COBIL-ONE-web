import ExcelJS from 'exceljs';
import { ParseError } from './errors';

export async function parseXlsx(bytes: Uint8Array): Promise<{
  columns: string[];
  rows: Record<string, string>[];
}> {
  if (bytes.byteLength > 20 * 1024 * 1024) {
    throw new ParseError('FILE_TOO_LARGE');
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as any);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount === 0) {
    return { columns: [], rows: [] };
  }

  const headerRow = worksheet.getRow(1);
  const columns: string[] = [];

  const colCount = headerRow.cellCount;
  for (let c = 1; c <= colCount; c++) {
    const cellVal = headerRow.getCell(c).value;
    const colName = cellVal !== null && cellVal !== undefined ? String(cellVal).trim() : '';
    columns.push(colName);
  }

  // 끝에 있는 빈 열들 잘라내기
  while (columns.length > 0 && columns[columns.length - 1] === '') {
    columns.pop();
  }

  // 중복 열 검사
  const seenCols = new Set<string>();
  for (const col of columns) {
    if (seenCols.has(col)) {
      throw new ParseError('DUPLICATE_COLUMN');
    }
    seenCols.add(col);
  }

  const rows: Record<string, string>[] = [];
  const dateKstFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  for (let r = 2; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);
    const rowObj: Record<string, string> = {};
    let hasValue = false;

    for (let c = 1; c <= columns.length; c++) {
      const colName = columns[c - 1];
      const cell = row.getCell(c);
      let cellStr = '';

      if (cell.value instanceof Date) {
        cellStr = dateKstFormatter.format(cell.value);
      } else if (cell.type === ExcelJS.ValueType.Date && cell.value) {
        cellStr = dateKstFormatter.format(new Date(cell.value as any));
      } else if (
        typeof cell.value === 'object' &&
        cell.value !== null &&
        'result' in cell.value
      ) {
        const res = (cell.value as any).result;
        if (res instanceof Date) {
          cellStr = dateKstFormatter.format(res);
        } else {
          cellStr = res !== null && res !== undefined ? String(res).trim() : '';
        }
      } else if (
        typeof cell.value === 'object' &&
        cell.value !== null &&
        'richText' in cell.value
      ) {
        const rt = (cell.value as any).richText as Array<{ text: string }>;
        cellStr = rt.map((t) => t.text).join('').trim();
      } else if (cell.value !== null && cell.value !== undefined) {
        cellStr = String(cell.value).trim();
      }

      if (cellStr.length > 0) {
        hasValue = true;
      }
      rowObj[colName] = cellStr;
    }

    if (!hasValue) continue;

    rows.push(rowObj);
    if (rows.length > 50000) {
      throw new ParseError('TOO_MANY_ROWS');
    }
  }

  return { columns, rows };
}
