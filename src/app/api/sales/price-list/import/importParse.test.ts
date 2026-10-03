import { describe, it, expect } from 'vitest';
import { parsePriceCell, parseDateCell, parseImportRows } from './importParse';

describe('importParse — 엑셀 셀 파싱', () => {
  it('단가: 숫자·천단위 쉼표 통과, 1500원·1.5·-3·빈 값은 null', () => {
    expect(parsePriceCell(1500)).toBe(1500);
    expect(parsePriceCell('1500')).toBe(1500);
    expect(parsePriceCell('1,500')).toBe(1500);
    expect(parsePriceCell('1500원')).toBeNull();
    expect(parsePriceCell('1.5')).toBeNull();
    expect(parsePriceCell(1.5)).toBeNull();
    expect(parsePriceCell('-3')).toBeNull();
    expect(parsePriceCell('')).toBeNull();
    expect(parsePriceCell(undefined)).toBeNull();
  });

  it('날짜: 구분자 3종·달력 검증·엑셀 날짜 셀은 UTC 날짜부(하루 밀림 없음)', () => {
    expect(parseDateCell('2026-03-05')).toBe('2026-03-05');
    expect(parseDateCell('2026.3.5')).toBe('2026-03-05');
    expect(parseDateCell('2026/03/05')).toBe('2026-03-05');
    expect(parseDateCell('2026-02-30')).toBeUndefined();
    expect(parseDateCell('26-03-05')).toBeUndefined();
    expect(parseDateCell('')).toBeNull();
    expect(parseDateCell(new Date(Date.UTC(2026, 2, 5)))).toBe('2026-03-05');
    expect(parseDateCell(new Date('invalid'))).toBeUndefined();
  });

  it('행 변환: 시작일 비면 오늘, 오류 행은 errors 로 분리, 수식 결과 문자열은 값으로만 취급', () => {
    const { rows, errors } = parseImportRows([
      { __row: 2, 거래처명: 'A사', 품목코드: 'SKU1', 품목명: '볼트', 단가: '1,500' },
      { __row: 3, 거래처명: 'A사', 품목코드: 'SKU2', 단가: '1500원' },
      { __row: 4, 거래처명: 'A사', 품목코드: '', 단가: 100 },
      { __row: 5, 거래처명: 'A사', 품목코드: 'SKU3', 단가: 100, 시작일: '2026-13-01' },
      { __row: 6, 거래처ID: 'C1', 품목코드: 'SKU4', 단가: 7, 시작일: '2026-04-01', 종료일: '2026-04-30', 비고: '메모' },
    ], '2026-10-03');
    expect(rows.map(r => r.row)).toEqual([2, 6]);
    expect(rows[0]).toMatchObject({ client_name: 'A사', item_code: 'SKU1', unit_price: 1500, valid_from: '2026-10-03', valid_to: null });
    expect(rows[1]).toMatchObject({ client_id: 'C1', valid_from: '2026-04-01', valid_to: '2026-04-30', note: '메모' });
    expect(errors.map(e => [e.row, e.code])).toEqual([[3, 'INVALID_PRICE'], [4, 'INVALID_INPUT'], [5, 'INVALID_PERIOD']]);
  });
});
