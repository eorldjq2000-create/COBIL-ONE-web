import { describe, it, expect } from 'vitest';
import { calculateTieredPrice } from './priceBookEngine';

describe('priceBookEngine', () => {
  it('calculateTieredPrice - 5대 등급별 기본 할인율 손계산 검증', () => {
    // basePrice 10000원 기준 손계산: VIP(20%->8000), GOLD(15%->8500), SILVER(10%->9000), BRONZE(5%->9500), STANDARD(0%->10000)
    const vip = calculateTieredPrice({ basePrice: 10000, customerGrade: 'VIP' });
    expect(vip.discountRate).toBe(0.20);
    expect(vip.finalUnitPrice).toBe(8000);
    expect(vip.totalAmount).toBe(8000);
    expect(vip.discountAmount).toBe(2000);

    const gold = calculateTieredPrice({ basePrice: 10000, customerGrade: 'GOLD' });
    expect(gold.discountRate).toBe(0.15);
    expect(gold.finalUnitPrice).toBe(8500);

    const silver = calculateTieredPrice({ basePrice: 10000, customerGrade: 'SILVER' });
    expect(silver.discountRate).toBe(0.10);
    expect(silver.finalUnitPrice).toBe(9000);

    const bronze = calculateTieredPrice({ basePrice: 10000, customerGrade: 'BRONZE' });
    expect(bronze.discountRate).toBe(0.05);
    expect(bronze.finalUnitPrice).toBe(9500);

    const standard = calculateTieredPrice({ basePrice: 10000, customerGrade: 'STANDARD' });
    expect(standard.discountRate).toBe(0.0);
    expect(standard.finalUnitPrice).toBe(10000);
  });

  it('calculateTieredPrice - 등록되지 않은 등급 입력 시 기본 단가(할인율 0%) 적용', () => {
    // 미등록 등급 'NON_EXISTENT'는 DEFAULT_PRICE_TIERS fallback 0% 적용 -> 10000원 유지
    const result = calculateTieredPrice({ basePrice: 10000, customerGrade: 'NON_EXISTENT' });
    expect(result.discountRate).toBe(0);
    expect(result.finalUnitPrice).toBe(10000);
  });

  it('calculateTieredPrice - 커스텀 할인율 지정 시 등급 할인율 무시 및 우선 적용', () => {
    // VIP 기본 20% 대신 customDiscountRate 0.08 적용 -> 10000 * (1 - 0.08) = 9200원
    const result = calculateTieredPrice({
      basePrice: 10000,
      customerGrade: 'VIP',
      customDiscountRate: 0.08,
    });
    expect(result.discountRate).toBe(0.08);
    expect(result.finalUnitPrice).toBe(9200);
  });

  it('calculateTieredPrice - 수량 100개 이상 구매 시 대량 구매 2% 추가 할인 보너스', () => {
    // 1000원 STANDARD(0%) 100개 구매 -> 0% + 2% = 2% 할인 -> 단가 980원, 총액 98,000원, 할인액 2,000원
    const result = calculateTieredPrice({ basePrice: 1000, qty: 100 });
    expect(result.discountRate).toBe(0.02);
    expect(result.finalUnitPrice).toBe(980);
    expect(result.totalAmount).toBe(98000);
    expect(result.discountAmount).toBe(2000);
  });

  it('calculateTieredPrice - 수량 500개 이상 구매 시 대량 구매 5% 추가 할인 보너스', () => {
    // 1000원 STANDARD(0%) 500개 구매 -> 0% + 5% = 5% 할인 -> 단가 950원, 총액 475,000원, 할인액 25,000원
    const result = calculateTieredPrice({ basePrice: 1000, qty: 500 });
    expect(result.discountRate).toBe(0.05);
    expect(result.finalUnitPrice).toBe(950);
    expect(result.totalAmount).toBe(475000);
    expect(result.discountAmount).toBe(25000);
  });

  it('calculateTieredPrice - 할인율 상한선 40%(0.40) 캡(cap) 적용', () => {
    // 커스텀 38% + 500개 보너스 5% = 43%이나 Math.min(0.40, ...)에 의해 40%로 제한 -> 10000 * 0.60 = 6000원
    const result = calculateTieredPrice({
      basePrice: 10000,
      customDiscountRate: 0.38,
      qty: 500,
    });
    expect(result.discountRate).toBe(0.40);
    expect(result.finalUnitPrice).toBe(6000);
  });

  it('calculateTieredPrice - 원 단위 반올림(Math.round) 규칙 손계산 검증', () => {
    // 1005원 BRONZE(5% 할인): 1005 * 0.95 = 954.75 -> 반올림 955원, 할인액 1005 - 955 = 50원
    const result = calculateTieredPrice({ basePrice: 1005, customerGrade: 'BRONZE' });
    expect(result.finalUnitPrice).toBe(955);
    expect(result.discountAmount).toBe(50);
  });

  it('calculateTieredPrice - 수량 0 입력 시 총액과 할인액은 0', () => {
    // 수량 0개: 단가는 10000원이나 totalAmount = 10000 * 0 = 0, discountAmount = 0
    const result = calculateTieredPrice({ basePrice: 10000, qty: 0 });
    expect(result.finalUnitPrice).toBe(10000);
    expect(result.totalAmount).toBe(0);
    expect(result.discountAmount).toBe(0);
  });

  it.skip('BUG: 음수 수량 입력 시 totalAmount가 음수로 계산됨(src/lib/sales/priceBookEngine.ts:45), 0 이상이어야 함', () => {
    // 음수 수량(-5) 입력 시 totalAmount가 음수가 아닌 0 이상이어야 함
    const result = calculateTieredPrice({ basePrice: 10000, qty: -5 });
    expect(result.totalAmount).toBeGreaterThanOrEqual(0);
  });

  it.skip('BUG: 수량 NaN 입력 시 totalAmount가 NaN으로 전파됨(src/lib/sales/priceBookEngine.ts:45), 유효한 숫자여야 함', () => {
    // NaN 수량 입력 시 totalAmount가 NaN이 아닌 유효한 유한수(Finite)여야 함
    const result = calculateTieredPrice({ basePrice: 10000, qty: NaN });
    expect(Number.isFinite(result.totalAmount)).toBe(true);
  });
});
