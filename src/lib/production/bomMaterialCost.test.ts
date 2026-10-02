import { describe, expect, it } from 'vitest';
import { computeBomMaterialCost } from './bomMaterialCost';

describe('computeBomMaterialCost', () => {
  const masterItems = [
    {
      id: 'item-1',
      sku_code: 'MAT-STEEL',
      item_name: '강판',
      moving_average_cost: 5000,
      cost_price: 4800,
      price: 6000,
    },
    {
      id: 'item-2',
      sku_code: 'MAT-PAINT',
      item_name: '페인트',
      cost_price: 2500,
      price: 3000,
    },
    {
      id: 'item-3',
      sku_code: 'MAT-BOLT',
      item_name: '볼트',
      price: 150,
    },
    {
      id: 'item-4',
      sku_code: 'MAT-NUT',
      item_name: '너트',
      price: 0, // 단가 없음
    },
  ];

  it('이동평균단가(moving_average_cost)가 최우선 적용된다', () => {
    const materials = [{ name: '강판', sku_code: 'MAT-STEEL', qty: 2, unit: 'kg' }];
    const res = computeBomMaterialCost(materials, masterItems);

    expect(res.totalCost).toBe(10000);
    expect(res.hasMissingCost).toBe(false);
    expect(res.items[0].unitCost).toBe(5000);
    expect(res.items[0].cost).toBe(10000);
    expect(res.missingCostMaterials).toHaveLength(0);
  });

  it('이동평균단가가 없으면 원가(cost_price)가 적용된다', () => {
    const materials = [{ name: '페인트', sku_code: 'MAT-PAINT', qty: 3, unit: 'L' }];
    const res = computeBomMaterialCost(materials, masterItems);

    expect(res.totalCost).toBe(7500);
    expect(res.items[0].unitCost).toBe(2500);
    expect(res.items[0].cost).toBe(7500);
  });

  it('이동평균단가와 원가가 모두 없으면 판매단가(price)가 적용된다', () => {
    const materials = [{ name: '볼트', sku_code: 'MAT-BOLT', qty: 10, unit: '개' }];
    const res = computeBomMaterialCost(materials, masterItems);

    expect(res.totalCost).toBe(1500);
    expect(res.items[0].unitCost).toBe(150);
    expect(res.items[0].cost).toBe(1500);
  });

  it('단가가 없거나 0원인 자재는 단가 없는 자재 목록에 포함된다', () => {
    const materials = [
      { name: '볼트', sku_code: 'MAT-BOLT', qty: 10, unit: '개' },
      { name: '너트', sku_code: 'MAT-NUT', qty: 10, unit: '개' },
      { name: '와셔', sku_code: 'MAT-WASHER', qty: 5, unit: '개' }, // 재고에 아예 없는 자재
    ];
    const res = computeBomMaterialCost(materials, masterItems);

    expect(res.totalCost).toBe(1500); // 볼트 1,500원만 합산
    expect(res.hasMissingCost).toBe(true);
    expect(res.missingCostMaterials).toEqual(['너트', '와셔']);
    expect(res.items[1].unitCost).toBeNull();
    expect(res.items[1].cost).toBeNull();
    expect(res.items[2].unitCost).toBeNull();
    expect(res.items[2].cost).toBeNull();
  });

  it('SKU가 지정되면 품목명이 달라도 SKU로 단가를 정확히 조회한다', () => {
    const materials = [{ name: '강판 임의이름', sku_code: 'MAT-STEEL', qty: 1, unit: 'kg' }];
    const res = computeBomMaterialCost(materials, masterItems);

    expect(res.items[0].unitCost).toBe(5000);
    expect(res.items[0].cost).toBe(5000);
    expect(res.totalCost).toBe(5000);
  });

  it('BOM 자재 목록이 비어있으면 0원을 반환한다', () => {
    const res = computeBomMaterialCost([], masterItems);
    expect(res.totalCost).toBe(0);
    expect(res.hasMissingCost).toBe(false);
    expect(res.items).toHaveLength(0);
  });
});
