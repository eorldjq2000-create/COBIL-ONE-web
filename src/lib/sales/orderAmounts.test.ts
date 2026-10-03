import { describe, it, expect } from 'vitest';
import {
  calculateLineAmount,
  calculateOrderAmounts,
  AmountOverflowError,
  InvalidAmountError,
  MAX_UNIT_PRICE,
  MAX_QUANTITY,
} from './orderAmounts';

describe('orderAmounts — 금액 계산 통일 모듈', () => {
  it('기본 수주 공급가 및 VAT 계산 (절사 기준)', () => {
    const res = calculateLineAmount({ quantity: 10, unit_price: 1200 });
    expect(res.supply_amount).toBe(12000);
    expect(res.vat).toBe(1200);
    expect(res.total_amount).toBe(13200);
  });

  it('1원 단가 계산', () => {
    const res = calculateLineAmount({ quantity: 7, unit_price: 1 });
    expect(res.supply_amount).toBe(7);
    expect(res.vat).toBe(0); // 7 * 0.1 = 0.7 -> floor 0
    expect(res.total_amount).toBe(7);
  });

  it('절사 경계값 확인 (소수점 버림)', () => {
    // 333 * 3 = 999 -> VAT 99 -> 총 1098
    const res = calculateLineAmount({ quantity: 3, unit_price: 333 });
    expect(res.supply_amount).toBe(999);
    expect(res.vat).toBe(99);
    expect(res.total_amount).toBe(1098);
  });

  it('부동소수점 단가 입력 시 곱한 후 정수 절사 (333.5 × 3 = 1000)', () => {
    const res = calculateLineAmount({ quantity: 3, unit_price: 333.5 });
    expect(res.unit_price).toBe(333.5);
    expect(res.supply_amount).toBe(1000);
    expect(res.vat).toBe(100);
    expect(res.total_amount).toBe(1100);
  });

  it('vat_included 모드 (견적서 호환 절사/분리)', () => {
    const res = calculateLineAmount({ quantity: 10, unit_price: 1100, vat_included: true });
    expect(res.total_amount).toBe(11000);
    expect(res.supply_amount).toBe(10000);
    expect(res.vat).toBe(1000);
  });

  it('여러 품목의 주문 총액 계산 및 합계 일치', () => {
    const items = [
      { quantity: 5, unit_price: 2500 },
      { quantity: 2, unit_price: 12500 },
    ];
    const orderRes = calculateOrderAmounts(items);
    expect(orderRes.total_supply_amount).toBe(12500 + 25000);
    expect(orderRes.total_vat).toBe(1250 + 2500);
    expect(orderRes.total_amount).toBe(37500 + 3750);
    expect(orderRes.items).toHaveLength(2);
  });

  it('단가 상한 (10억) 및 수량 상한 (1,000만) 초과 시 InvalidAmountError', () => {
    expect(() => calculateLineAmount({ quantity: 1, unit_price: MAX_UNIT_PRICE + 1 }))
      .toThrow(InvalidAmountError);
    expect(() => calculateLineAmount({ quantity: MAX_QUANTITY + 1, unit_price: 1000 }))
      .toThrow(InvalidAmountError);
  });

  it('음수 또는 0 수량 입력 시 InvalidAmountError', () => {
    expect(() => calculateLineAmount({ quantity: 0, unit_price: 1000 })).toThrow(InvalidAmountError);
    expect(() => calculateLineAmount({ quantity: -5, unit_price: 1000 })).toThrow(InvalidAmountError);
    expect(() => calculateLineAmount({ quantity: 1, unit_price: -100 })).toThrow(InvalidAmountError);
  });

  it('Number.isSafeInteger 초과 시 AmountOverflowError 발생', () => {
    // 임의의 비안전 정수 입력
    expect(() => calculateLineAmount({ quantity: Number.MAX_SAFE_INTEGER, unit_price: 1000 }))
      .toThrow(InvalidAmountError);
  });

  it('견적(vat 별도)·수주가 같은 입력에서 1원도 다르지 않다 — 333.5×3, 1원 단가, 큰 수량', () => {
    const cases = [[333.5, 3], [1, 1], [1, 9_999_999], [999_999_999, 10], [101, 7]];
    for (const [price, qty] of cases) {
      const quotation = calculateOrderAmounts([{ quantity: qty, unit_price: price }], false);
      const order = calculateLineAmount({ quantity: qty, unit_price: price });
      expect(quotation.total_supply_amount).toBe(order.supply_amount);
      expect(quotation.total_vat).toBe(order.vat);
      expect(quotation.total_amount).toBe(order.total_amount);
    }
    expect(calculateLineAmount({ quantity: 3, unit_price: 333.5 }).supply_amount).toBe(1000);
  });

  it('주문 합계가 안전 정수를 넘으면 AmountOverflowError (Review #9)', () => {
    const big = { quantity: 10_000_000, unit_price: 1_000_000_000 };
    expect(() => calculateOrderAmounts(Array.from({ length: 2000 }, () => big))).toThrow(AmountOverflowError);
  });
});
