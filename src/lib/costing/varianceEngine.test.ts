import { describe, expect, it } from 'vitest';
import {
  calculateOrderVariance,
  determinePrimaryCause,
  OrderActualInputs,
  OrderStandardInputs,
} from './varianceEngine';

describe('varianceEngine', () => {
  const baseStd: OrderStandardInputs = {
    order_id: 'PO-1001',
    product_name: '브래킷A',
    quantity: 100,
    standard_unit_material_cost: 3000,
    standard_unit_labor_cost: 1000,
    standard_unit_overhead_cost: 500,
    standard_hours_per_unit: 0.04, // 100개 기준 총 4시간
    standard_labor_rate: 25000,
  };

  it('재료 가격 상승 시 재료 가격 차이가 주원인으로 산출된다', () => {
    // 실제 재료단가 3500원 (표준 3000원 대비 +500원), 실제수량 100개
    const act: OrderActualInputs = {
      actual_material_cost: 350000,
      actual_material_qty: 100,
      standard_material_qty: 100,
      actual_material_unit_price: 3500,
      standard_material_unit_price: 3000,
      actual_hours: 4,
      actual_labor_rate: 25000,
      actual_overhead_cost: 50000,
    };

    const res = calculateOrderVariance(baseStd, act);

    // 표준총원가: 300,000 + 100,000 + 50,000 = 450,000
    // 실제총원가: 350,000 + 100,000 + 50,000 = 500,000
    // 총차이: +50,000
    expect(res.standard_total_cost).toBe(450000);
    expect(res.actual_total_cost).toBe(500000);
    expect(res.total_variance).toBe(50000);
    expect(res.material_price_variance).toBe(50000);
    expect(res.material_qty_variance).toBe(0);
    expect(res.labor_rate_variance).toBe(0);
    expect(res.labor_eff_variance).toBe(0);
    expect(res.overhead_variance).toBe(0);
    expect(res.primary_cause).toBe('재료 가격');
  });

  it('재료 투입량 초과 시 재료 수량 차이가 주원인으로 산출된다', () => {
    // 실제 수량 120개 투입 (표준 100개 대비 +20개), 단가는 3000원 동일
    const act: OrderActualInputs = {
      actual_material_cost: 360000,
      actual_material_qty: 120,
      standard_material_qty: 100,
      actual_material_unit_price: 3000,
      standard_material_unit_price: 3000,
      actual_hours: 4,
      actual_labor_rate: 25000,
      actual_overhead_cost: 50000,
    };

    const res = calculateOrderVariance(baseStd, act);

    // 수량 차이: (120 - 100) * 3000 = 60,000
    expect(res.material_qty_variance).toBe(60000);
    expect(res.material_price_variance).toBe(0);
    expect(res.primary_cause).toBe('재료 수량');
  });

  it('노무 시간 초과 시 노무 능률 차이가 주원인으로 산출된다', () => {
    // 실제 작업 6시간 소요 (표준 4시간 대비 +2시간)
    const act: OrderActualInputs = {
      actual_material_cost: 300000,
      actual_hours: 6,
      actual_labor_rate: 25000,
      actual_overhead_cost: 50000,
    };

    const res = calculateOrderVariance(baseStd, act);

    // 능률 차이: (6 - 4) * 25000 = 50,000
    expect(res.labor_eff_variance).toBe(50000);
    expect(res.labor_rate_variance).toBe(0);
    expect(res.primary_cause).toBe('노무 능률');
  });

  it('임률 변동 시 노무 임률 차이가 주원인으로 산출된다', () => {
    // 실제 시간당 30,000원 (표준 25,000원 대비 +5,000원), 작업 4시간
    const act: OrderActualInputs = {
      actual_material_cost: 300000,
      actual_hours: 4,
      actual_labor_rate: 30000,
      actual_overhead_cost: 50000,
    };

    const res = calculateOrderVariance(baseStd, act);

    // 임률 차이: (30000 - 25000) * 4 = 20,000
    expect(res.labor_rate_variance).toBe(20000);
    expect(res.labor_eff_variance).toBe(0);
    expect(res.primary_cause).toBe('노무 임률');
  });

  it('간접비 차이가 가장 크면 간접비가 주원인으로 산출된다', () => {
    const act: OrderActualInputs = {
      actual_material_cost: 300000,
      actual_hours: 4,
      actual_labor_rate: 25000,
      actual_overhead_cost: 150000, // 표준 50,000 대비 +100,000
    };

    const res = calculateOrderVariance(baseStd, act);

    expect(res.overhead_variance).toBe(100000);
    expect(res.primary_cause).toBe('간접비');
  });

  it('차이가 전혀 없으면 차이 없음으로 판정한다', () => {
    const cause = determinePrimaryCause({
      material_price: 0,
      material_qty: 0,
      labor_rate: 0,
      labor_eff: 0,
      overhead: 0,
    });
    expect(cause).toBe('차이 없음');
  });
});
