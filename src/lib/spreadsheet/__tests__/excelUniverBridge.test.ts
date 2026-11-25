import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import {
  xlsxBufferToUniverSnapshot,
  univerSnapshotToXlsxBuffer,
} from '../excelUniverBridge';

describe('excelUniverBridge', () => {
  it('round-trips xlsx buffer <-> Univer IWorkbookData preserving sheets, values, formulas, widths, and styles', async () => {
    const wb = new ExcelJS.Workbook();
    const sheet1 = wb.addWorksheet('매출현황');
    sheet1.getColumn(1).width = 24;
    sheet1.getColumn(2).width = 16;

    const headerCell = sheet1.getCell('A1');
    headerCell.value = '품목명';
    headerCell.font = { bold: true, italic: true, size: 12, color: { argb: 'FF1E293B' } };
    headerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    headerCell.alignment = { horizontal: 'center', vertical: 'middle' };

    sheet1.getCell('B1').value = '금액';
    sheet1.getCell('A2').value = '노트북';
    sheet1.getCell('B2').value = 1500000;
    sheet1.getCell('B2').numFmt = '#,##0';
    sheet1.getCell('A3').value = '모니터';
    sheet1.getCell('B3').value = 450000;
    sheet1.getCell('A4').value = '합계';
    sheet1.getCell('B4').value = { formula: 'SUM(B2:B3)', result: 1950000 };
    sheet1.getCell('C2').value = true;

    const sheet2 = wb.addWorksheet('요약');
    sheet2.getCell('A1').value = '완료';

    const inputArrayBuffer = await wb.xlsx.writeBuffer();
    const inputBuffer = Buffer.from(inputArrayBuffer);

    const snapshot = await xlsxBufferToUniverSnapshot(inputBuffer, { name: '테스트통합문서' });
    expect(snapshot.name).toBe('테스트통합문서');
    expect(snapshot.sheetOrder.length).toBe(2);

    const firstSheetId = snapshot.sheetOrder[0];
    const firstSheet = snapshot.sheets[firstSheetId];
    expect(firstSheet?.name).toBe('매출현황');
    expect(firstSheet?.cellData?.[0]?.[0]?.v).toBe('품목명');
    expect(firstSheet?.cellData?.[1]?.[1]?.v).toBe(1500000);
    expect(firstSheet?.cellData?.[3]?.[1]?.f).toBe('=SUM(B2:B3)');
    expect(firstSheet?.cellData?.[1]?.[2]?.v).toBe(true);
    expect(firstSheet?.columnData?.[0]?.w).toBeGreaterThan(100);

    const styleRef = firstSheet?.cellData?.[0]?.[0]?.s;
    const resolvedStyle = typeof styleRef === 'string' ? snapshot.styles[styleRef] : styleRef;
    expect(resolvedStyle?.bl).toBe(1);
    expect(resolvedStyle?.it).toBe(1);
    expect(resolvedStyle?.fs).toBe(12);
    expect(resolvedStyle?.cl?.rgb).toBe('#1E293B');
    expect(resolvedStyle?.bg?.rgb).toBe('#E2E8F0');

    const outputBuffer = await univerSnapshotToXlsxBuffer(snapshot);
    expect(Buffer.isBuffer(outputBuffer)).toBe(true);

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(outputBuffer as unknown as Parameters<typeof reloaded.xlsx.load>[0]);
    expect(reloaded.worksheets.map((ws) => ws.name)).toEqual(['매출현황', '요약']);

    const outSheet1 = reloaded.getWorksheet('매출현황')!;
    expect(outSheet1.getCell('A1').value).toBe('품목명');
    expect(outSheet1.getCell('A1').font?.bold).toBe(true);
    expect(outSheet1.getCell('A1').font?.italic).toBe(true);
    expect(outSheet1.getCell('A1').font?.size).toBe(12);
    expect(outSheet1.getCell('B2').value).toBe(1500000);
    expect(outSheet1.getCell('B2').numFmt).toBe('#,##0');
    expect(outSheet1.getCell('C2').value).toBe(true);
    expect(outSheet1.getCell('B4').value).toMatchObject({ formula: 'SUM(B2:B3)' });
    expect(outSheet1.getColumn(1).width).toBeCloseTo(24, 0);
  });

  it('handles empty snapshot gracefully', async () => {
    const emptyWb = new ExcelJS.Workbook();
    const buf = Buffer.from(await emptyWb.xlsx.writeBuffer());
    const snap = await xlsxBufferToUniverSnapshot(buf);
    expect(snap.sheetOrder.length).toBe(1);
    const out = await univerSnapshotToXlsxBuffer(snap);
    expect(out.byteLength).toBeGreaterThan(0);
  });
});
