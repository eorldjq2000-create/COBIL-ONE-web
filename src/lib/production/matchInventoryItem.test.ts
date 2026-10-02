import { describe, expect, it } from 'vitest';
import { matchInventoryItem } from './matchInventoryItem';

describe('matchInventoryItem', () => {
  const sampleItems = [
    { id: 'item-1', sku_code: 'MAT-STEEL-01', item_name: '강판 A' },
    { id: 'item-2', sku_code: 'MAT-STEEL-02', item_name: '강판 B' },
    { id: 'item-3', sku_code: 'MAT-BOLT-M4', item_name: '볼트 M4' },
    { id: 'item-4', sku_code: '', item_name: '레거시 자재' },
  ];

  it('SKU가 일치하면 이름을 보지 않고 SKU 일치 품목을 반환한다 (SKU 우선)', () => {
    // target의 이름이 다르더라도 SKU가 일치하면 해당 품목 매칭
    const result = matchInventoryItem(sampleItems, {
      sku_code: 'MAT-STEEL-01',
      name: '이름이 변경된 강판',
    });
    expect(result).toBeDefined();
    expect(result?.id).toBe('item-1');
  });

  it('SKU 대소문자와 공백을 무시하고 매칭한다', () => {
    const result = matchInventoryItem(sampleItems, {
      sku_code: '  mat-steel-01  ',
      name: '강판 A',
    });
    expect(result?.id).toBe('item-1');
  });

  it('SKU가 없을 때 이름으로 품목을 찾는다 (이름 보조)', () => {
    const result = matchInventoryItem(sampleItems, {
      name: '강판 B',
    });
    expect(result?.id).toBe('item-2');
  });

  it('SKU가 빈 문자열일 때 이름으로 품목을 찾는다 (이름 보조)', () => {
    const result = matchInventoryItem(sampleItems, {
      sku_code: '',
      name: '레거시 자재',
    });
    expect(result?.id).toBe('item-4');
  });

  it('SKU를 줬는데 못 찾으면 이름으로 넘어가지 않고 오류를 던진다 (오차감 방지)', () => {
    expect(() => {
      matchInventoryItem(sampleItems, {
        sku_code: 'MAT-UNKNOWN',
        name: '강판 A', // 이름은 존재하지만 SKU가 다름
      });
    }).toThrowError(/MAT-UNKNOWN/);
  });

  it('SKU를 줬는데 못 찾은 경우 에러 메시지에 자재 이름이 포함된다', () => {
    expect(() => {
      matchInventoryItem(sampleItems, {
        sku_code: 'MAT-NOT-FOUND',
        name: '특수 베어링',
      });
    }).toThrowError(/특수 베어링/);
  });

  it('동일한 SKU가 2개 이상 존재하면 모호 오류를 던진다', () => {
    const dupItems = [
      { id: 'dup-1', sku_code: 'DUP-SKU', item_name: '중복 1' },
      { id: 'dup-2', sku_code: 'DUP-SKU', item_name: '중복 2' },
    ];
    expect(() => {
      matchInventoryItem(dupItems, {
        sku_code: 'DUP-SKU',
        name: '중복 품목',
      });
    }).toThrowError(/모호/);
  });

  it('allowNotFound 옵션이 true일 경우 SKU를 못 찾아도 에러 대신 null을 반환한다', () => {
    const result = matchInventoryItem(
      sampleItems,
      {
        sku_code: 'MAT-NOT-FOUND',
        name: '신규 품목',
      },
      { allowNotFound: true }
    );
    expect(result).toBeNull();
  });

  it('SKU와 이름이 모두 없으면 null을 반환한다', () => {
    const result = matchInventoryItem(sampleItems, {});
    expect(result).toBeNull();
  });
});
