import ExcelJS from 'exceljs';
import { describe, it, expect } from 'vitest';
import type { FilingFormDef } from './forms/types';
import { writeFilingXlsx } from './writeXlsx';

const mockXlsxForm: FilingFormDef = {
  id: 'TEST_XLSX_FORM',
  agency: 'NHIS',
  kind: 'ACQ',
  validFromYear: 2026,
  validToYear: 9999,
  version: '2026-v1',
  output: { type: 'xlsx', sheetName: '건강보험취득', headerRows: 1 },
  columns: [
    { key: 'formulaCol', header: '수식테스트', type: 'text', required: true, source: 'EMPLOYEE' },
    { key: 'digitsCol', header: '숫자문자열', type: 'digits', required: true, source: 'RRN' },
    { key: 'dateCol', header: '날짜', type: 'date8', required: true, source: 'EVENT' },
    { key: 'amountCol', header: '금액', type: 'amount', required: true, source: 'PAYROLL' },
  ],
  supplementFields: [],
  submit_guide: [],
  source: 'INTERNAL_STANDARD',
  verified: false,
};

describe('writeFilingXlsx', () => {
  it('verified: false 일 때 1행 참고용 배너, 2행 머리글, 3행 데이터 및 전 셀 문자열 저장', async () => {
    const rows = [
      {
        formulaCol: '=SUM(A1)',
        digitsCol: '0012',
        dateCol: '20261010',
        amountCol: '1000000',
      },
      {
        formulaCol: '일반문자',
        digitsCol: '9999',
        dateCol: '20261231',
        amountCol: 50000,
      },
    ];

    const buffer = await writeFilingXlsx(mockXlsxForm, rows);
    expect(Buffer.isBuffer(buffer)).toBe(true);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);

    const worksheet = workbook.getWorksheet('건강보험취득');
    expect(worksheet).toBeDefined();
    if (!worksheet) return;

    // 시트 이름 및 행 수 확인 (배너 1 + 머리글 1 + 데이터 2 = 4행)
    expect(worksheet.name).toBe('건강보험취득');
    expect(worksheet.rowCount).toBe(4);

    // 1행: 참고용 배너
    const row1 = worksheet.getRow(1);
    expect(row1.getCell(1).value).toBe('참고용 — 공식 서식 확인 전');

    // 2행: 머리글
    const row2 = worksheet.getRow(2);
    expect(row2.getCell(1).value).toBe('수식테스트');
    expect(row2.getCell(2).value).toBe('숫자문자열');
    expect(row2.getCell(3).value).toBe('날짜');
    expect(row2.getCell(4).value).toBe('금액');

    // 3행 & 4행: 데이터 행 전수 검증
    let formulaCount = 0;
    for (let r = 3; r <= 4; r++) {
      const dataRow = worksheet.getRow(r);
      for (let c = 1; c <= 4; c++) {
        const cell = dataRow.getCell(c);
        expect(cell.type).toBe(ExcelJS.ValueType.String);
        expect(cell.numFmt).toBe('@');
        if (cell.type === ExcelJS.ValueType.Formula || cell.formula) {
          formulaCount++;
        }
      }
    }
    expect(formulaCount).toBe(0);

    // 값 일치 검증
    const row3 = worksheet.getRow(3);
    expect(row3.getCell(1).value).toBe('=SUM(A1)');
    expect(row3.getCell(2).value).toBe('0012');
    expect(row3.getCell(3).value).toBe('20261010');
    expect(row3.getCell(4).value).toBe('1000000');
  });

  it('verified: true 인 경우 참고용 배너 없이 1행이 머리글', async () => {
    const verifiedForm: FilingFormDef = {
      ...mockXlsxForm,
      verified: true,
    };
    const rows = [{ formulaCol: 'A', digitsCol: '1', dateCol: '20260101', amountCol: '100' }];

    const buffer = await writeFilingXlsx(verifiedForm, rows);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('건강보험취득');
    expect(worksheet).toBeDefined();
    if (!worksheet) return;

    expect(worksheet.rowCount).toBe(2);
    expect(worksheet.getRow(1).getCell(1).value).toBe('수식테스트');
    expect(worksheet.getRow(2).getCell(1).value).toBe('A');
  });

  it('unverifiedBanner 옵션을 명시적으로 false 로 주면 배너 제외', async () => {
    const buffer = await writeFilingXlsx(mockXlsxForm, [], { unverifiedBanner: false });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as any);
    const worksheet = workbook.getWorksheet('건강보험취득');
    expect(worksheet?.rowCount).toBe(1);
    expect(worksheet?.getRow(1).getCell(1).value).toBe('수식테스트');
  });

  it('xlsx 서식이 아닐 경우 FORM_NOT_XLSX 예외 발생', async () => {
    const fixedForm: FilingFormDef = {
      ...mockXlsxForm,
      output: {
        type: 'fixed',
        encoding: 'EUC-KR',
        recordLength: 30,
        lineEnd: 'CRLF',
      },
    };
    await expect(writeFilingXlsx(fixedForm, [])).rejects.toThrow('FORM_NOT_XLSX');
  });
});
