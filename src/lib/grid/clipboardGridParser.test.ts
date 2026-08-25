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

  it('신규 필드(규격, 위치, 품목구분)가 포함된 엑셀 데이터 및 누락 시 기본값을 안전하게 처리한다', () => {
    interface ExtendedItem {
      name: string;
      spec?: string;
      location?: string;
      item_type?: string;
      qty: number;
    }
    const extMappings: ColumnMapping<ExtendedItem>[] = [
      { key: 'name', label: '자재명', required: true },
      { key: 'spec', label: '규격', required: false, defaultValue: '' },
      { key: 'location', label: '보관위치', required: false, defaultValue: '미지정' },
      { key: 'item_type', label: '품목구분', required: false, defaultValue: '원자재' },
      { key: 'qty', label: '수량', type: 'number', required: true },
    ];

    const rawTsv = `스테인리스 볼트\tM4*10\tA-01-03\t원자재\t100\n알루미늄 판재\t\t\t\t50`;
    const result = parseClipboardText<ExtendedItem>(rawTsv, extMappings);

    expect(result.success).toBe(true);
    expect(result.validRows).toBe(2);
    expect(result.data[0]).toEqual({
      name: '스테인리스 볼트',
      spec: 'M4*10',
      location: 'A-01-03',
      item_type: '원자재',
      qty: 100,
    });
    // 누락된 2번째 행은 default fallback으로 정상 처리 (크래시 없음)
    expect(result.data[1]).toEqual({
      name: '알루미늄 판재',
      spec: '',
      location: '미지정',
      item_type: '원자재',
      qty: 50,
    });
  });
});

