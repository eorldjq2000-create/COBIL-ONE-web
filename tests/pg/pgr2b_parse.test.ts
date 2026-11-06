import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { parseTable } from '../../src/server/import/parse';
import { ParseError } from '../../src/server/import/errors';

describe('PGR2B Parse: CSV & XLSX parsing unit tests', () => {
  it('parses CSV with quotes, commas, newlines, and escaped quotes', async () => {
    const csvContent =
      'code,name,desc\r\n' +
      'P01,"Apple, Inc.","Line 1\nLine 2"\r\n' +
      'P02,"Say ""Hello""",Regular\r\n';
    const bytes = new TextEncoder().encode(csvContent);
    const result = await parseTable(bytes, 'text/csv');

    expect(result.columns).toEqual(['code', 'name', 'desc']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      code: 'P01',
      name: 'Apple, Inc.',
      desc: 'Line 1\nLine 2',
    });
    expect(result.rows[1]).toEqual({
      code: 'P02',
      name: 'Say "Hello"',
      desc: 'Regular',
    });
  });

  it('handles UTF-8 BOM and CRLF', async () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const text = 'col1,col2\r\nval1,val2\r\n';
    const textBytes = new TextEncoder().encode(text);
    const bytes = new Uint8Array(bom.length + textBytes.length);
    bytes.set(bom, 0);
    bytes.set(textBytes, bom.length);

    const result = await parseTable(bytes, 'text/csv');
    expect(result.columns).toEqual(['col1', 'col2']);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toEqual({ col1: 'val1', col2: 'val2' });
  });

  it('skips empty rows in CSV', async () => {
    const csv = 'colA,colB\n\nvalA,valB\n   \n\nvalC,valD\n';
    const bytes = new TextEncoder().encode(csv);
    const result = await parseTable(bytes, 'text/csv');
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({ colA: 'valA', colB: 'valB' });
    expect(result.rows[1]).toEqual({ colA: 'valC', colB: 'valD' });
  });

  it('throws DUPLICATE_COLUMN on duplicate header names', async () => {
    const csv = 'name,code,name\n1,2,3\n';
    const bytes = new TextEncoder().encode(csv);
    await expect(parseTable(bytes, 'text/csv')).rejects.toThrow('DUPLICATE_COLUMN');
  });

  it('throws ENCODING_UNSUPPORTED on invalid UTF-8 bytes', async () => {
    // 0xFF 0xFE is not valid UTF-8
    const bytes = new Uint8Array([0xff, 0xfe, 0xc0, 0xaf]);
    await expect(parseTable(bytes, 'text/csv')).rejects.toThrow('ENCODING_UNSUPPORTED');
  });

  it('validates 50,000 / 50,001 rows boundary', async () => {
    // 50,000 rows
    const header = 'id,val\n';
    const row = '1,test\n';
    const bytes50k = new TextEncoder().encode(header + row.repeat(50000));
    const res50k = await parseTable(bytes50k, 'text/csv');
    expect(res50k.rows).toHaveLength(50000);

    // 50,001 rows
    const bytes50001 = new TextEncoder().encode(header + row.repeat(50001));
    await expect(parseTable(bytes50001, 'text/csv')).rejects.toThrow('TOO_MANY_ROWS');
  });

  it('throws FILE_TOO_LARGE when bytes > 20MB', async () => {
    const dummyBytes = new Uint8Array(20 * 1024 * 1024 + 1);
    await expect(parseTable(dummyBytes, 'text/csv')).rejects.toThrow('FILE_TOO_LARGE');
  });

  it('parses XLSX with dates formatted as YYYY-MM-DD in KST', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['sku', 'name', 'created_date']);
    // 2026-11-06T15:30:00Z is 2026-11-07 00:30:00 in KST (UTC+9)
    const testDate = new Date('2026-11-06T15:30:00.000Z');
    ws.addRow(['SKU-001', 'Test Item', testDate]);

    const buf = await wb.xlsx.writeBuffer();
    const bytes = new Uint8Array(buf as ArrayBuffer);

    const result = await parseTable(
      bytes,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(result.columns).toEqual(['sku', 'name', 'created_date']);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].sku).toBe('SKU-001');
    expect(result.rows[0].name).toBe('Test Item');
    expect(result.rows[0].created_date).toBe('2026-11-07');
  });
});
