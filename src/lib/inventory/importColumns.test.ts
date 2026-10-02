import { describe, expect, it } from 'vitest';
import { autoMap, validateRow } from './importColumns';

describe('importColumns - autoMap & validateRow', () => {
  it('별칭 자동 매핑: 한글 및 영문 별칭을 올바른 필드로 매핑한다', () => {
    const headers = [
      '자재명',
      '바코드(SKU)',
      '규격',
      '보관위치',
      '품목구분',
      '수량',
      '단위',
      '포장단위',
      '입수량',
      '안전재고',
      '단가',
      '최대재고',
      '거래처',
      '알수없는열',
    ];

    const mapping = autoMap(headers);
    expect(mapping['자재명']).toBe('item_name');
    expect(mapping['바코드(SKU)']).toBe('sku_code');
    expect(mapping['규격']).toBe('spec');
    expect(mapping['보관위치']).toBe('location');
    expect(mapping['품목구분']).toBe('item_type');
    expect(mapping['수량']).toBe('quantity');
    expect(mapping['단위']).toBe('unit');
    expect(mapping['포장단위']).toBe('pack_unit');
    expect(mapping['입수량']).toBe('pack_size');
    expect(mapping['안전재고']).toBe('safety_stock');
    expect(mapping['단가']).toBe('price');
    expect(mapping['최대재고']).toBe('max_stock');
    expect(mapping['거래처']).toBe('target_client');
    expect(mapping['알수없는열']).toBeNull();
  });

  it('매핑 덮어쓰기: 사용자가 지정한 매핑으로 행 데이터를 검증 및 추출한다', () => {
    const raw = {
      헤더A: '부품-XYZ',
      헤더B: '150',
      헤더C: 'BOX',
    };
    const customMapping = {
      헤더A: 'item_name',
      헤더B: 'quantity',
      헤더C: 'unit',
    };

    const res = validateRow(raw, customMapping);
    expect(res.errors).toEqual([]);
    expect(res.values.item_name).toBe('부품-XYZ');
    expect(res.values.quantity).toBe(150);
    expect(res.values.unit).toBe('BOX');
  });

  it('"abc" -> 오류: 숫자 칸에 문자열 입력 시 "숫자 아님: 수량" 오류를 반환한다', () => {
    const raw = {
      자재명: '나사',
      수량: 'abc',
    };
    const mapping = { 자재명: 'item_name', 수량: 'quantity' };

    const res = validateRow(raw, mapping);
    expect(res.errors).toContain('숫자 아님: 수량');
  });

  it('빈 숫자 칸 허용: 수량/단가 등 숫자 칸이 빈 문자열인 경우 에러 없이 허용한다', () => {
    const raw = {
      자재명: '볼트',
      수량: '',
      단가: null,
      안전재고: undefined,
    };
    const mapping = {
      자재명: 'item_name',
      수량: 'quantity',
      단가: 'price',
      안전재고: 'safety_stock',
    };

    const res = validateRow(raw, mapping);
    expect(res.errors).toEqual([]);
    expect(res.values.item_name).toBe('볼트');
    expect(res.values.quantity).toBeUndefined();
    expect(res.values.price).toBeUndefined();
  });

  it('음수 불가: 숫자 칸에 음수 입력 시 "음수 불가: 수량" 오류를 반환한다', () => {
    const raw = {
      자재명: '너트',
      수량: -5,
      단가: -100,
    };
    const mapping = {
      자재명: 'item_name',
      수량: 'quantity',
      단가: 'price',
    };

    const res = validateRow(raw, mapping);
    expect(res.errors.some((e) => e.includes('음수 불가'))).toBe(true);
    expect(res.errors).toContain('음수 불가: 수량');
    expect(res.errors).toContain('음수 불가: 단가');
  });

  it('pack 한쪽만 입력 시 오류: 포장단위만 있거나 입수량만 있으면 pack 오류를 반환한다', () => {
    const raw1 = {
      자재명: '와셔',
      포장단위: 'BOX',
      입수량: '',
    };
    const mapping = {
      자재명: 'item_name',
      포장단위: 'pack_unit',
      입수량: 'pack_size',
    };

    const res1 = validateRow(raw1, mapping);
    expect(res1.errors.some((e) => e.includes('pack 오류'))).toBe(true);

    const raw2 = {
      자재명: '와셔',
      포장단위: '',
      입수량: 50,
    };
    const res2 = validateRow(raw2, mapping);
    expect(res2.errors.some((e) => e.includes('pack 오류'))).toBe(true);

    const raw3 = {
      자재명: '와셔',
      포장단위: 'BOX',
      입수량: 50,
    };
    const res3 = validateRow(raw3, mapping);
    expect(res3.errors).toEqual([]);
    expect(res3.values.pack_unit).toBe('BOX');
    expect(res3.values.pack_size).toBe(50);
  });

  it('품목명 빈 칸 시 "품목명 없음" 오류를 반환한다', () => {
    const raw = {
      자재명: '   ',
      수량: 10,
    };
    const mapping = { 자재명: 'item_name', 수량: 'quantity' };

    const res = validateRow(raw, mapping);
    expect(res.errors).toContain('품목명 없음');
  });
});
