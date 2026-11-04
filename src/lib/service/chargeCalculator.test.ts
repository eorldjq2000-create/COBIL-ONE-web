import { describe, it, expect } from 'vitest';
import { calculateServiceCharge } from './chargeCalculator';

describe('chargeCalculator', () => {
  it('부품과 공임의 공급가액, 부가세 10% 절사 및 합계 금액을 정확히 계산한다', () => {
    const parts = [
      { qty: 2, unit_price: 15000 }, // 30,000 원
      { qty: 1, unit_price: 12550 }, // 12,550 원
    ];
    // 부품합계: 42,550 원
    // 90분, 시간당 공임 40,000 원 -> (90/60) * 40,000 = 60,000 원
    // 공급가액: 102,550 원
    // 부가세: floor(102,550 * 0.1) = 10,255 원
    // 합계: 112,805 원
    const res = calculateServiceCharge(parts, 90, 40000);
    expect(res.partsAmount).toBe(42550);
    expect(res.laborAmount).toBe(60000);
    expect(res.supplyAmount).toBe(102550);
    expect(res.vatAmount).toBe(10255);
    expect(res.totalAmount).toBe(112805);
  });

  it('부품이 없을 때 공임만으로 계산된다', () => {
    // 45분, 시간당 공임 50,000 원 -> floor((45/60) * 50,000) = 37,500 원
    // 부가세: floor(3,750 원)
    // 합계: 41,250 원
    const res = calculateServiceCharge([], 45, 50000);
    expect(res.partsAmount).toBe(0);
    expect(res.laborAmount).toBe(37500);
    expect(res.supplyAmount).toBe(37500);
    expect(res.vatAmount).toBe(3750);
    expect(res.totalAmount).toBe(41250);
  });

  it('공임이 0일 때 부품 금액만으로 계산된다', () => {
    const parts = [{ qty: 1, unit_price: 25000 }];
    const res = calculateServiceCharge(parts, 0, 0);
    expect(res.partsAmount).toBe(25000);
    expect(res.laborAmount).toBe(0);
    expect(res.supplyAmount).toBe(25000);
    expect(res.vatAmount).toBe(2500);
    expect(res.totalAmount).toBe(27500);
  });
});
