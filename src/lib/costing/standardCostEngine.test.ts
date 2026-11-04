import { describe, expect, it } from 'vitest';
import {
  calculateStandardCost,
  CircularBomError,
  RawBomDoc,
  RawInventoryItem,
  RawRoutingStep,
} from './standardCostEngine';
import type { CostSettings } from './types';

describe('standardCostEngine', () => {
  const settings: CostSettings = {
    labor_rate_per_hour: 25000,
    overhead_accounts: ['511', '512'],
    allocation_base: 'LABOR_HOURS',
    overhead_rate_per_hour: 5000,
  };

  it('단일 완제품의 표준원가를 재료비, 노무비, 간접비로 정확히 계산한다', () => {
    const boms: RawBomDoc[] = [
      {
        product_name: '브래킷A',
        materials: [
          { name: '강판 2T', qty: 2, unit: 'EA', sku_code: 'MAT-STEEL' },
          { name: '볼트 M6', qty: 4, unit: 'EA', sku_code: 'MAT-BOLT' },
        ],
      },
    ];

    const items: RawInventoryItem[] = [
      { id: '1', item_name: '강판 2T', sku_code: 'MAT-STEEL', standard_cost: 3200 },
      { id: '2', item_name: '볼트 M6', sku_code: 'MAT-BOLT', standard_cost: 150 },
    ];

    const routings: RawRoutingStep[] = [
      { item: '브래킷A', stationName: '프레스', standard_hours: 0.1, stepNumber: 1 }, // 6분
    ];

    const result = calculateStandardCost({ product_name: '브래킷A' }, boms, items, routings, settings);

    // 재료비: 3200*2 + 150*4 = 6400 + 600 = 7000
    // 노무비: 0.1 * 25000 = 2500
    // 간접비: 0.1 * 5000 = 500
    // 총합: 10000
    expect(result.material_cost).toBe(7000);
    expect(result.labor_cost).toBe(2500);
    expect(result.overhead_cost).toBe(500);
    expect(result.total_cost).toBe(10000);
    expect(result.missing_price_count).toBe(0);
  });

  it('반제품이 포함된 다단계 BOM 재귀 계산을 정상 수행한다', () => {
    const boms: RawBomDoc[] = [
      {
        product_name: '완제품 모듈',
        materials: [
          { name: '서브 어셈블리', qty: 1, unit: 'EA' },
          { name: '외부 케이스', qty: 1, unit: 'EA', sku_code: 'CASE-01' },
        ],
      },
      {
        product_name: '서브 어셈블리',
        materials: [
          { name: '원자재 칩', qty: 2, unit: 'EA', sku_code: 'CHIP-01' },
        ],
      },
    ];

    const items: RawInventoryItem[] = [
      { id: 'c1', item_name: '원자재 칩', sku_code: 'CHIP-01', standard_cost: 500 },
      { id: 'c2', item_name: '외부 케이스', sku_code: 'CASE-01', standard_cost: 2000 },
    ];

    const routings: RawRoutingStep[] = [
      { item: '서브 어셈블리', stationName: 'SMT 라인', standard_hours: 0.2 }, // 노무: 5000, 간접: 1000 -> 서브 총원가: 1000 + 6000 = 7000
      { item: '완제품 모듈', stationName: '최종 조립', standard_hours: 0.1 },  // 노무: 2500, 간접: 500
    ];

    const result = calculateStandardCost({ product_name: '완제품 모듈' }, boms, items, routings, settings);

    // 서브어셈블리: 재료(500*2=1000) + 노무(0.2*25000=5000) + 간접(0.2*5000=1000) = 7000
    // 완제품: 재료 = 서브어셈블리(7000*1) + 케이스(2000*1) = 9000
    // 노무 = 0.1*25000 = 2500
    // 간접 = 0.1*5000 = 500
    // 완제품 총원가 = 12000
    expect(result.material_cost).toBe(9000);
    expect(result.labor_cost).toBe(2500);
    expect(result.overhead_cost).toBe(500);
    expect(result.total_cost).toBe(12000);
    expect(result.materials[0].children).toHaveLength(1);
  });

  it('BOM 순환 참조 발생 시 CircularBomError를 발생시킨다', () => {
    const boms: RawBomDoc[] = [
      {
        product_name: '부품A',
        materials: [{ name: '부품B', qty: 1 }],
      },
      {
        product_name: '부품B',
        materials: [{ name: '부품A', qty: 1 }],
      },
    ];

    expect(() =>
      calculateStandardCost({ product_name: '부품A' }, boms, [], [], settings)
    ).toThrowError(CircularBomError);
  });

  it('표준단가가 없으면 최근 입고/이동평균 단가로 대체하고 플래그를 설정한다', () => {
    const boms: RawBomDoc[] = [
      {
        product_name: '테스트제품',
        materials: [
          { name: '자재1', qty: 1, sku_code: 'MAT-1' },
          { name: '자재2', qty: 1, sku_code: 'MAT-2' },
        ],
      },
    ];

    const items: RawInventoryItem[] = [
      { id: '1', item_name: '자재1', sku_code: 'MAT-1', moving_average_cost: 1200 }, // 표준단가 없음, 이동평균 있음
      { id: '2', item_name: '자재2', sku_code: 'MAT-2' }, // 단가 전혀 없음
    ];

    const result = calculateStandardCost({ product_name: '테스트제품' }, boms, items, [], settings);

    expect(result.materials[0].is_fallback).toBe(true);
    expect(result.materials[0].unit_cost).toBe(1200);
    expect(result.materials[1].has_missing_price).toBe(true);
    expect(result.missing_price_count).toBe(1);
    expect(result.total_cost).toBe(1200);
  });
});
