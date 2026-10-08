import { describe, it, expect } from 'vitest';
import { applyPreview, DEFAULT_BIN, type InstructLine } from './shipmentInstructLines';

describe('shipmentInstructLines applyPreview', () => {
  const baseLines: InstructLine[] = [
    { item_key: 'k1', item_name: '상품A', remaining: 5, qty: 5, bin_location_code: DEFAULT_BIN },
    { item_key: 'k2', item_name: '상품B', remaining: 3, qty: 3, bin_location_code: DEFAULT_BIN },
  ];

  it('미리보기 없음(null / undefined / empty) → 원래 결과와 동일', () => {
    expect(applyPreview(baseLines, null)).toEqual(baseLines);
    expect(applyPreview(baseLines, undefined)).toEqual(baseLines);
    expect(applyPreview(baseLines, [])).toEqual(baseLines);
  });

  it('applyPreview 병합: location_code, match, available 채우기 (null이면 기본값 유지)', () => {
    const preview = [
      { item_key: 'k1', location_code: 'A-01-01', match: 'EXACT' as const, available: 10 },
      { item_key: 'k2', location_code: null, match: 'NOT_FOUND' as const, available: 0 },
    ];
    const res = applyPreview(baseLines, preview);
    expect(res).toHaveLength(2);
    const k1 = res.find((l) => l.item_key === 'k1');
    const k2 = res.find((l) => l.item_key === 'k2');
    expect(k1?.bin_location_code).toBe('A-01-01');
    expect(k1?.match).toBe('EXACT');
    expect(k1?.available).toBe(10);

    expect(k2?.bin_location_code).toBe(DEFAULT_BIN);
    expect(k2?.match).toBe('NOT_FOUND');
    expect(k2?.available).toBe(0);
  });

  it('applyPreview 정렬: 위치 코드 있는 행 먼저 오름차순, 없는 행(기본값)은 뒤 이름순', () => {
    const lines: InstructLine[] = [
      { item_key: '1', item_name: '참외', remaining: 1, qty: 1, bin_location_code: DEFAULT_BIN },
      { item_key: '2', item_name: '사과', remaining: 1, qty: 1, bin_location_code: DEFAULT_BIN },
      { item_key: '3', item_name: '수박', remaining: 1, qty: 1, bin_location_code: DEFAULT_BIN },
      { item_key: '4', item_name: '바나나', remaining: 1, qty: 1, bin_location_code: DEFAULT_BIN },
    ];
    const preview = [
      { item_key: '1', location_code: null, match: 'NOT_FOUND' as const },
      { item_key: '2', location_code: 'LOC-Z', match: 'EXACT' as const },
      { item_key: '3', location_code: 'LOC-A', match: 'EXACT' as const },
      { item_key: '4', location_code: null, match: 'AMBIGUOUS' as const },
    ];

    const sorted = applyPreview(lines, preview);
    expect(sorted.map((s) => s.item_name)).toEqual([
      '수박', // LOC-A
      '사과', // LOC-Z
      '바나나', // 위치 없음 - 이름순
      '참외', // 위치 없음 - 이름순
    ]);
  });
});
