import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { worksheetToJson, extractCellValue } from './exceljsRead';

describe('extractCellValue', () => {
  it('returns primitives as-is', () => {
    expect(extractCellValue('hello')).toBe('hello');
    expect(extractCellValue(12345)).toBe(12345);
    expect(extractCellValue(0)).toBe(0);
    expect(extractCellValue(true)).toBe(true);
    expect(extractCellValue(false)).toBe(false);
  });

  it('handles null and undefined', () => {
    expect(extractCellValue(null)).toBeUndefined();
    expect(extractCellValue(undefined)).toBeUndefined();
  });

  it('preserves Date objects', () => {
    const testDate = new Date('2026-08-17T00:00:00.000Z');
    expect(extractCellValue(testDate)).toBe(testDate);
  });

  it('extracts result from formula objects', () => {
    expect(extractCellValue({ formula: 'SUM(A1:A2)', result: 300 })).toBe(300);
    expect(extractCellValue({ formula: 'CONCAT(A1, B1)', result: 'Result' })).toBe('Result');
  });

  it('extracts text from richText objects', () => {
    const richTextVal = {
      richText: [
        { text: 'Hello ' },
        { text: 'World', font: { bold: true } },
      ],
    };
    expect(extractCellValue(richTextVal)).toBe('Hello World');
  });

  it('extracts text/link from hyperlink objects', () => {
    expect(extractCellValue({ text: 'Google', hyperlink: 'https://google.com' })).toBe('Google');
    expect(extractCellValue({ text: 'https://google.com', hyperlink: 'https://google.com' })).toBe('https://google.com');
  });
});

describe('worksheetToJson', () => {
  it('correctly maps worksheet rows to JSON objects using headers', async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('TestSheet');

    worksheet.addRow(['이름', '나이', '직책', '비고']);
    worksheet.addRow(['홍길동', 30, '개발자', '']);
    worksheet.addRow(['이순신', 45, '팀장', '특이사항']);

    const result = worksheetToJson(worksheet);

    expect(result).toEqual([
      { 이름: '홍길동', 나이: 30, 직책: '개발자' },
      { 이름: '이순신', 나이: 45, 직책: '팀장', 비고: '특이사항' },
    ]);
  });

  it('skips completely empty rows by default', async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('EmptyRows');

    worksheet.addRow(['ID', 'Name']);
    worksheet.addRow(['1', 'Item 1']);
    worksheet.addRow(['', '']); // empty row
    worksheet.addRow(['2', 'Item 2']);

    const result = worksheetToJson(worksheet);

    expect(result).toEqual([
      { ID: '1', Name: 'Item 1' },
      { ID: '2', Name: 'Item 2' },
    ]);
  });

  it('handles workbook created, buffered, and loaded back', async () => {
    const originalWb = new ExcelJS.Workbook();
    const originalWs = originalWb.addWorksheet('Transactions');

    const testDate = new Date('2026-08-17T00:00:00.000Z');
    originalWs.addRow(['거래일시', '적요', '입금액', '출금액']);
    originalWs.addRow([testDate, '급여 입금', 3000000, 0]);
    originalWs.addRow(['2026-08-18', '식대 지출', 0, 15000]);

    const buffer = await originalWb.xlsx.writeBuffer();

    const loadedWb = new ExcelJS.Workbook();
    await loadedWb.xlsx.load(buffer as any);
    const loadedWs = loadedWb.getWorksheet('Transactions');

    expect(loadedWs).toBeDefined();
    if (!loadedWs) return;

    const result = worksheetToJson(loadedWs);

    expect(result).toHaveLength(2);
    expect(result[0]['적요']).toBe('급여 입금');
    expect(result[0]['입금액']).toBe(3000000);
    expect(result[0]['출금액']).toBe(0);
    expect(result[0]['거래일시']).toBeInstanceOf(Date);

    expect(result[1]['적요']).toBe('식대 지출');
    expect(result[1]['입금액']).toBe(0);
    expect(result[1]['출금액']).toBe(15000);
  });

  it('formats Date to YYYY-MM-DD string when formatDateToString option is true', async () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('DateTest');

    const testDate = new Date('2026-08-17T00:00:00.000Z');
    worksheet.addRow(['Date', 'Memo']);
    worksheet.addRow([testDate, 'Date test']);

    const result = worksheetToJson(worksheet, { formatDateToString: true });

    expect(result).toEqual([
      { Date: '2026-08-17', Memo: 'Date test' },
    ]);
  });

  it('returns empty array when worksheet is empty or has no header', () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Empty');

    expect(worksheetToJson(worksheet)).toEqual([]);
  });
});
