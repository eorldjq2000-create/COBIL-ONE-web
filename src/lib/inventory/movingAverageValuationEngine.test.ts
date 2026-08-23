import { describe, it, expect } from 'vitest';
import {
  calculateInboundMovingAverage,
  calculateOutboundValuation,
  calculateTotalInventoryValuation
} from './movingAverageValuationEngine';

describe('movingAverageValuationEngine - Moving Average Cost & COGS', () => {
  it('최초 입고: 100개 @ 1,000원 -> 이동평균단가 1,000원, 총평가액 100,000원', () => {
    const result = calculateInboundMovingAverage({
      item_id: 'ITEM-01',
      current_quantity: 0,
      current_moving_average_cost: 0,
      inbound_quantity: 100,
      inbound_unit_cost: 1000,
    });

    expect(result.current_quantity).toBe(100);
    expect(result.moving_average_cost).toBe(1000);
    expect(result.total_valuation_amount).toBe(100000);
  });

  it('추가 입고: 100개 @ 1,000원 보유 중 + 100개 @ 2,000원 추가 입고 -> 이동평균단가 1,500원', () => {
    const result = calculateInboundMovingAverage({
      item_id: 'ITEM-01',
      current_quantity: 100,
      current_moving_average_cost: 1000,
      inbound_quantity: 100,
      inbound_unit_cost: 2000,
    });

    expect(result.current_quantity).toBe(200);
    expect(result.moving_average_cost).toBe(1500);
    expect(result.total_valuation_amount).toBe(300000); // 200 * 1500
  });

  it('출고 시 매출원가(COGS) 계산: 200개 @ 1,500원 중 50개 출고 -> 매출원가 75,000원, 잔여 150개', () => {
    const result = calculateOutboundValuation({
      item_id: 'ITEM-01',
      current_quantity: 200,
      current_moving_average_cost: 1500,
      outbound_quantity: 50,
    });

    expect(result.applied_unit_cost).toBe(1500);
    expect(result.cogs_amount).toBe(75000);
    expect(result.remaining_quantity).toBe(150);
    expect(result.remaining_valuation_amount).toBe(225000);
  });

  it('보유 수량 초과 출고 시도 방어: 10개 보유 중 20개 출고 시 실제 출고 10개로 제한', () => {
    const result = calculateOutboundValuation({
      item_id: 'ITEM-02',
      current_quantity: 10,
      current_moving_average_cost: 500,
      outbound_quantity: 20,
    });

    expect(result.outbound_quantity).toBe(10);
    expect(result.cogs_amount).toBe(5000);
    expect(result.remaining_quantity).toBe(0);
  });

  it('전사 기말 재고 총평가액 집계', () => {
    const total = calculateTotalInventoryValuation([
      { quantity: 150, moving_average_cost: 1500 }, // 225,000
      { quantity: 50, moving_average_cost: 2000 },  // 100,000
      { quantity: 10, moving_average_cost: 300 },   // 3,000
    ]);
    expect(total).toBe(328000);
  });
});
