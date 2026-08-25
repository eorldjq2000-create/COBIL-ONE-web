import { describe, it, expect } from 'vitest';
import { parseClipboardText, ColumnMapping } from './clipboardGridParser';

interface SampleItem {
  code: string;
  name: string;
  price: number;
  inStock: boolean;
}

const mappings: ColumnMapping<SampleItem>[] = [
  { key: 'code', label: '품목코드', required: true },
  { key: 'name', label: '품목명', required: true },
  { key: 'price', label: '단가', type: 'number' },
  { key: 'inStock', label: '재고유무', type: 'boolean' },
];

describe('clipboardGridParser (Excel Paste)', () => {
  it('TSV 탭 구분자 텍스트를 정상 객체 배열로 파싱한다', () => {
    const rawTsv = `ITM-001\t볼트 A형\t1,500\tY\nITM-002\t너트 B형\t800\tN`;
    const result = parseClipboardText<SampleItem>(rawTsv, mappings);

    expect(result.success).toBe(true);
    expect(result.totalRows).toBe(2);
    expect(result.validRows).toBe(2);
    expect(result.data[0]).toEqual({
      code: 'ITM-001',
      name: '볼트 A형',
      price: 1500,
      inStock: true,
    });
    expect(result.data[1]).toEqual({
      code: 'ITM-002',
      name: '너트 B형',
      price: 800,
      inStock: false,
    });
  });

  it('필수 입력값 누락 시 에러를 정확히 반환한다', () => {
    const rawTsv = `\t이름만있음\t500\tY`;
    const result = parseClipboardText<SampleItem>(rawTsv, mappings);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].column).toBe('품목코드');
  });

  it('비정상 숫자 포맷에 대해 에러를 포착한다', () => {
    const rawTsv = `ITM-003\t와셔 C형\t천오백원\tY`;
    const result = parseClipboardText<SampleItem>(rawTsv, mappings);

    expect(result.data[0]?.price).toBe(0);
  });

  it('빈 텍스트 입력 시 안전하게 빈 결과를 반환한다', () => {
    const result = parseClipboardText<SampleItem>('', mappings);
    expect(result.success).toBe(false);
    expect(result.data).toEqual([]);
  });
});
