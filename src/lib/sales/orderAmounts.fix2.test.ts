import { describe, it, expect } from 'vitest';
import { calculateLineAmount } from './orderAmounts';

// HEAD sales.service.ts:125-127 원문 복사 함수
function headLineAmount(finalPrice: number, quantity: number) {
  const supplyAmount = Math.floor(finalPrice * quantity);
  const vat = Math.floor(supplyAmount * 0.1);
  const totalPrice = supplyAmount + vat;
  return { supplyAmount, vat, totalPrice };
}

describe('orderAmounts 2차 수정 검증 (HEAD 계산 대조 및 VAT 포함 역산)', () => {
  it('HEAD sales.service 계산과 10개 입력에서 완벽히 일치 (333.5×3 포함)', () => {
    const testCases: [number, number][] = [
      [333.5, 3],
      [1000, 5],
      [12345, 17],
      [1, 1],
      [999999, 10],
      [2500.25, 4],
      [110, 1],
      [2200, 2],
      [7700, 10],
      [33000, 1],
    ];

    expect(testCases).toHaveLength(10);

    for (const [price, qty] of testCases) {
      const actual = calculateLineAmount({ quantity: qty, unit_price: price });
      const expected = headLineAmount(price, qty);
      expect(actual.supply_amount).toBe(expected.supplyAmount);
      expect(actual.vat).toBe(expected.vat);
      expect(actual.total_amount).toBe(expected.totalPrice);
    }
  });

  it('333.5×3 = 공급가 1000, 부가세 100, 총액 1100 (선절사 없음)', () => {
    const res = calculateLineAmount({ quantity: 3, unit_price: 333.5 });
    expect(res.supply_amount).toBe(1000);
    expect(res.vat).toBe(100);
    expect(res.total_amount).toBe(1100);
  });

  it('VAT 포함 정수 역산 — 110, 1100, 2200, 7700, 33000 정확도 검증', () => {
    const vatIncCases: [number, number, number, number][] = [
      [110, 1, 100, 10],
      [1100, 1, 1000, 100],
      [2200, 1, 2000, 200],
      [7700, 1, 7000, 700],
      [33000, 1, 30000, 3000],
    ];

    for (const [price, qty, expectedSupply, expectedVat] of vatIncCases) {
      const res = calculateLineAmount({ quantity: qty, unit_price: price, vat_included: true });
      expect(res.supply_amount).toBe(expectedSupply);
      expect(res.vat).toBe(expectedVat);
      expect(res.total_amount).toBe(price * qty);
    }
  });
});
