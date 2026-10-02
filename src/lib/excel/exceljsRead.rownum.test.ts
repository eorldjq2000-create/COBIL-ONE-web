import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { worksheetToJson } from './exceljsRead';

describe('worksheetToJson - withRowNumber', () => {
  it('withRowNumber: true 설정 시 각 행에 1-indexed 엑셀 행 번호(__row)를 주입한다', () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('RowTest');

    // Row 1: Header
    worksheet.addRow(['품목명', '수량']);
    // Row 2: First data row
    worksheet.addRow(['자재A', 100]);
    // Row 3: Second data row
    worksheet.addRow(['자재B', 200]);

    const result = worksheetToJson<Record<string, unknown>>(worksheet, { withRowNumber: true });

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      품목명: '자재A',
      수량: 100,
      __row: 2,
    });
    expect(result[1]).toEqual({
      품목명: '자재B',
      수량: 200,
      __row: 3,
    });
  });

  it('withRowNumber 미지정 또는 false 시 __row 필드가 포함되지 않는다', () => {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('DefaultTest');

    worksheet.addRow(['품목명', '수량']);
    worksheet.addRow(['자재A', 100]);

    const defaultResult = worksheetToJson<Record<string, unknown>>(worksheet);
    expect(defaultResult[0].__row).toBeUndefined();

    const explicitFalseResult = worksheetToJson<Record<string, unknown>>(worksheet, { withRowNumber: false });
    expect(explicitFalseResult[0].__row).toBeUndefined();
  });
});
