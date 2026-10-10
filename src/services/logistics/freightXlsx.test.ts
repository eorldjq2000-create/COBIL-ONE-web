import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { buildFreightWorkbook, type FreightXlsxCostItem } from './freightXlsx';
import { summarizeFreight } from '@/lib/logistics/freightSummary';

describe('freightXlsx', () => {
  it('builds valid workbook with 2 sheets, headers, totals, safe cells, and numeric amounts', async () => {
    const summary = summarizeFreight([
      { type: 'HIRED', vendor_name: '가람운수', amount: 10000, billed_amount: 11000, confirmed: true },
      { type: 'PARCEL', vendor_name: 'CJ', amount: 3000, billed_amount: 3000, confirmed: false },
    ]);

    const dangerousMemos = ['=SUM(A1)', '+1', '-1', '@x'];
    const costs: FreightXlsxCostItem[] = [
      {
        id: 'c1',
        type: 'HIRED',
        vendor_name: '가람운수',
        sheet_id: 's1',
        shipment_id: null,
        tracking_number: null,
        amount: 10000,
        billed_amount: 11000,
        confirmed: true,
        memo: dangerousMemos[0],
      },
      {
        id: 'c2',
        type: 'PARCEL',
        vendor_name: 'CJ',
        sheet_id: null,
        shipment_id: 'sh1',
        tracking_number: 'TRK1',
        amount: null, // empty amount
        billed_amount: null,
        confirmed: false,
        memo: dangerousMemos[1],
      },
      {
        id: 'c3',
        type: 'HIRED',
        vendor_name: dangerousMemos[2],
        sheet_id: null,
        shipment_id: null,
        tracking_number: null,
        amount: 5000,
        billed_amount: 5000,
        confirmed: false,
        memo: dangerousMemos[3],
      },
    ];

    const buf = await buildFreightWorkbook('2026-10', summary, costs);
    expect(Buffer.isBuffer(buf)).toBe(true);

    // Re-read buffer with exceljs
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);

    // 1. Sheet names
    const sheets = wb.worksheets.map(s => s.name);
    expect(sheets).toEqual(['요약', '상세']);

    // 2. Summary Sheet check
    const wsSummary = wb.getWorksheet('요약')!;
    const headerRow = wsSummary.getRow(1).values as string[];
    expect(headerRow.slice(1)).toEqual(['구분', '업체', '건수', '장부 합', '청구 합', '차이', '미확인']);

    // Check last row is 합계
    const lastRow = wsSummary.getRow(wsSummary.rowCount).values as any[];
    expect(lastRow[1]).toBe('합계');
    expect(lastRow[3]).toBe(summary.total.count);
    expect(lastRow[4]).toBe(summary.total.ledger_sum);

    // 3. Detail Sheet check
    const wsDetail = wb.getWorksheet('상세')!;
    const detailHeader = wsDetail.getRow(1).values as string[];
    expect(detailHeader.slice(1)).toEqual([
      '구분', '업체', '문서 ID', '배차표 ID', '출하 ID', '송장', '장부 금액', '청구 금액', '확인', '메모',
    ]);

    // Check row 2 (c1): amount is numeric, memo does not start with '='
    const row2 = wsDetail.getRow(2).values as any[];
    expect(row2[7]).toBe(10000);
    expect(typeof row2[7]).toBe('number');
    expect(String(row2[10]).startsWith('=')).toBe(false);
    expect(row2[10]).toBe("'=SUM(A1)");

    // Check row 3 (c2): amount is null/empty, memo does not start with '+'
    const row3 = wsDetail.getRow(3).values as any[];
    expect(row3[7] ?? '').toBe('');
    expect(row3[10]).toBe("'+1");

    // Check row 4 (c3): vendor starts with '-', memo with '@'
    const row4 = wsDetail.getRow(4).values as any[];
    expect(row4[2]).toBe("'-1");
    expect(row4[10]).toBe("'@x");
  });

  it('caps detail sheet at 5,000 rows when input exceeds 5,000', async () => {
    const summary = summarizeFreight([]);
    const largeCosts: FreightXlsxCostItem[] = [];
    for (let i = 0; i < 5005; i++) {
      largeCosts.push({
        id: `cost_${i}`,
        type: 'HIRED',
        vendor_name: '업체',
        sheet_id: null,
        shipment_id: null,
        tracking_number: null,
        amount: 1000,
        billed_amount: 1000,
        confirmed: true,
        memo: '',
      });
    }

    const buf = await buildFreightWorkbook('2026-10', summary, largeCosts);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);

    const wsDetail = wb.getWorksheet('상세')!;
    // 1 header row + 5000 data rows = 5001 rows
    expect(wsDetail.rowCount).toBe(5001);
  });
});
