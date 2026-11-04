import { describe, it, expect } from 'vitest';
import { calculateTotalCost } from './costCalculator';

describe('costCalculator', () => {
  it('calculates zero for empty items', () => {
    const res = calculateTotalCost([]);
    expect(res).toEqual({ supplyAmount: 0, vatAmount: 0, totalAmount: 0 });
  });

  it('calculates supply, vat (10% floor) and total amount correctly', () => {
    const items = [
      { description: '노트북 대여료', amount: 50000 },
      { description: '소프트웨어 라이선스', amount: 15555 },
    ];
    // 공급가액: 65,555원
    // 부가세: 6,555원 (Math.floor(6555.5))
    // 총합: 72,110원
    const res = calculateTotalCost(items);
    expect(res.supplyAmount).toBe(65555);
    expect(res.vatAmount).toBe(6555);
    expect(res.totalAmount).toBe(72110);
  });

  it('ignores negative amounts', () => {
    const items = [
      { description: '정상 금액', amount: 10000 },
      { description: '잘못된 음수 금액', amount: -5000 },
    ];
    const res = calculateTotalCost(items);
    expect(res.supplyAmount).toBe(10000);
    expect(res.vatAmount).toBe(1000);
    expect(res.totalAmount).toBe(11000);
  });
});
