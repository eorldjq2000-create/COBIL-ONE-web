import { describe, it, expect } from 'vitest';
import { allocateLandedCost } from './landedCost';
import type { ImportLineItem } from './types';

describe('allocateLandedCost (수입 부대비용 및 입고원가 배분 엔진)', () => {
  const sampleLines: ImportLineItem[] = [
    {
      item_id: 'item-sensor-a',
      item_name: '센서A',
      qty: 1000,
      unit_price_foreign: 10,
      amount_foreign: 10000,
      weight_kg: 200,
    },
    {
      item_id: 'item-cable-b',
      item_name: '케이블B',
      qty: 500,
      unit_price_foreign: 4,
      amount_foreign: 2000,
      weight_kg: 300,
    },
  ];

  it('WIREFRAME 예시: 단일 품목 관세 및 부대비용 단가 계산이 정확해야 한다', () => {
    const singleLine: ImportLineItem[] = [
      {
        item_id: 'sensor-a',
        item_name: '센서A',
        qty: 1000,
        unit_price_foreign: 10,
        amount_foreign: 10000,
      },
    ];

    const result = allocateLandedCost(
      singleLine,
      {
        duty: 1104000,
        vat: 1490400,
        costs: [{ type: 'FREIGHT', amount_krw: 420000 }],
      },
      'VALUE',
      { fx_rate: 1380 }
    );

    expect(result.total_goods_krw).toBe(13800000);
    expect(result.total_duty_krw).toBe(1104000);
    expect(result.total_costs_krw).toBe(420000);
    expect(result.total_extra_krw).toBe(1524000);
    expect(result.lines[0].landed_unit_cost_krw).toBe(15324);
    expect(result.total_landed_cost_krw).toBe(15324000);
  });

  it('VALUE(금액 기준) 배분: 83.33% / 16.67% 비율 배분 및 합계 1원 단위 보정', () => {
    const totalExtra = 1000003;
    const result = allocateLandedCost(sampleLines, totalExtra, 'VALUE', { fx_rate: 1300 });

    const sumAllocated = result.lines.reduce((acc, l) => acc + (l.allocated_cost_krw || 0), 0);
    expect(sumAllocated).toBe(totalExtra);
    expect(result.rounding_adjustment).toBe(0);
    expect(result.lines[0].allocated_cost_krw).toBe(Math.round(totalExtra * (10000 / 12000)));
    expect(result.lines[1].allocated_cost_krw).toBe(totalExtra - result.lines[0].allocated_cost_krw!);
  });

  it('QTY(수량 기준) 배분: 1000개 vs 500개 (2:1 비율) 배분 및 단수 보정', () => {
    const totalExtra = 100000;
    const result = allocateLandedCost(sampleLines, totalExtra, 'QTY', { fx_rate: 1300 });

    const sumAllocated = result.lines.reduce((acc, l) => acc + (l.allocated_cost_krw || 0), 0);
    expect(sumAllocated).toBe(totalExtra);
    expect(result.lines[0].allocated_cost_krw).toBe(66667);
    expect(result.lines[1].allocated_cost_krw).toBe(33333);
  });

  it('WEIGHT(중량 기준) 배분: 200kg vs 300kg (2:3 비율) 배분', () => {
    const totalExtra = 500000;
    const result = allocateLandedCost(sampleLines, totalExtra, 'WEIGHT', { fx_rate: 1300 });

    const sumAllocated = result.lines.reduce((acc, l) => acc + (l.allocated_cost_krw || 0), 0);
    expect(sumAllocated).toBe(totalExtra);
    expect(result.lines[0].allocated_cost_krw).toBe(200000);
    expect(result.lines[1].allocated_cost_krw).toBe(300000);
  });

  it('부가가치세(VAT)는 입고원가 배분에서 제외되어야 한다', () => {
    const result = allocateLandedCost(
      sampleLines,
      {
        duty: 100000,
        vat: 500000,
        fee: 20000,
        costs: [{ type: 'FREIGHT', amount_krw: 80000 }],
      },
      'VALUE',
      { fx_rate: 1300 }
    );

    expect(result.total_extra_krw).toBe(200000);
    const sumAllocated = result.lines.reduce((acc, l) => acc + (l.allocated_cost_krw || 0), 0);
    expect(sumAllocated).toBe(200000);
  });

  it('품목이 빈 배열이면 안전하게 빈 결과를 반환한다', () => {
    const result = allocateLandedCost([], 100000, 'VALUE');
    expect(result.lines).toHaveLength(0);
    expect(result.total_landed_cost_krw).toBe(0);
  });
});
