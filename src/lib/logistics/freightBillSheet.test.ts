import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { parseBillWorkbook } from './freightBillSheet';

async function buildXlsx(fn: (sheet: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Sheet1');
  fn(sheet, wb);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

describe('freightBillSheet', () => {
  it('머리글 운송장번호/청구금액 정상 파싱 및 실제 행 번호 매핑', async () => {
    const buf = await buildXlsx((sheet) => {
      sheet.addRow(['운송장번호', '청구금액']);
      sheet.addRow(['1234567890', 3000]);
      sheet.addRow(['', '']); // 둘 다 빈 행 -> 건너뜀
      sheet.addRow(['9876543210', '4,000원']);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.headerRow).toBe(1);
    expect(res.rows).toEqual([
      { row: 2, trackingRaw: '1234567890', amountRaw: 3000 },
      { row: 4, trackingRaw: '9876543210', amountRaw: '4,000원' },
    ]);
  });

  it('제목 줄 3개 뒤 4행 머리글 및 간략 머리글(송장, 운임) 인식', async () => {
    const buf = await buildXlsx((sheet) => {
      sheet.addRow(['CJ대한통운 정산내역']);
      sheet.addRow(['정산월: 2026-10']);
      sheet.addRow(['']);
      sheet.addRow(['순번', '송장', '운임', '비고']);
      sheet.addRow([1, '1234567890', 2500, '정상']);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.headerRow).toBe(4);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].row).toBe(5);
  });

  it('머리글 우선순위 및 동일 열 후보 방어를 검증한다', async () => {
    const buf = await buildXlsx((sheet) => {
      // 1열: 송장일자 (송장 포함하나 운송장번호보다 후순위)
      // 2열: 운송장번호 (최우선)
      // 3열: 운임 (후순위)
      // 4열: 청구금액 (최우선)
      sheet.addRow(['송장일자', '운송장번호', '운임', '청구금액']);
      sheet.addRow(['2026-10-01', 1234567890, 1000, 3000]);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.rows[0].trackingRaw).toBe(1234567890);
    expect(res.rows[0].amountRaw).toBe(3000);
  });

  it('같은 열이 두 역할 후보인 경우 다른 열을 선택한다', async () => {
    const buf = await buildXlsx((sheet) => {
      // 1열: '송장청구금액' -> tracking kw 매칭 후 amount kw 후보 배제
      // 2열: '청구금액' -> amount kw 매칭
      sheet.addRow(['송장청구금액', '청구금액']);
      sheet.addRow([1234567890, 5000]);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.rows[0].trackingRaw).toBe(1234567890);
    expect(res.rows[0].amountRaw).toBe(5000);
  });

  it('머리글 미발견 시 첫 비어있지 않은 행의 셀들을 headers로 반환한다', async () => {
    const buf = await buildXlsx((sheet) => {
      sheet.addRow(['']);
      sheet.addRow(['날짜', '고객명', '수량']);
      sheet.addRow(['2026-10-01', '홍길동', 5]);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('HEADER_NOT_FOUND');
    expect(res.headers).toEqual(['날짜', '고객명', '수량']);
  });

  it('숫자, 수식, 서식있는 텍스트 셀을 올바르게 읽는다', async () => {
    const buf = await buildXlsx((sheet) => {
      sheet.addRow(['운송장번호', '청구금액']);
      sheet.addRow([
        { richText: [{ text: '1234567890' }] },
        { formula: '1000+2000', result: 3000 },
      ]);
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.rows[0].trackingRaw).toBe('1234567890');
    expect(res.rows[0].amountRaw).toBe(3000);
  });

  it('시트 0개는 NO_SHEET, 파일 오류는 INVALID_FILE을 반환한다', async () => {
    const emptyWb = new ExcelJS.Workbook();
    const emptyBuf = Buffer.from(await emptyWb.xlsx.writeBuffer());
    const resNoSheet = await parseBillWorkbook(emptyBuf);
    expect(resNoSheet).toEqual({ ok: false, code: 'NO_SHEET' });

    expect(await parseBillWorkbook(Buffer.from('not a zip'))).toEqual({
      ok: false,
      code: 'INVALID_FILE',
    });
    expect(await parseBillWorkbook(Buffer.from([]))).toEqual({
      ok: false,
      code: 'INVALID_FILE',
    });
    expect(await parseBillWorkbook(Buffer.from([0x50, 0x4b, 0x00]))).toEqual({
      ok: false,
      code: 'INVALID_FILE',
    });
  });

  it('5000줄 초과 시 TOO_MANY_ROWS를 반환한다', async () => {
    const buf = await buildXlsx((sheet) => {
      sheet.addRow(['운송장번호', '청구금액']);
      for (let i = 1; i <= 5001; i++) {
        sheet.addRow([`12345678${i}`, 3000]);
      }
    });

    const res = await parseBillWorkbook(buf);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('TOO_MANY_ROWS');
  });
});
