import { describe, expect, it } from 'vitest';
import { computeSubscriptionTotal, normalizeCredits, SubscriptionPricingModule } from './subscriptionPricing';

const TEST_MODULES: SubscriptionPricingModule[] = [
  { id: 'core', price: 10000, required: true },
  { id: 'scm', price: 20000, required: false },
  { id: 'production', price: 25000, required: false },
  { id: 'sales', price: 20000, required: false },
  { id: 'finance', price: 30000, required: false },
  { id: 'hr', price: 20000, required: false },
  { id: 'approval', price: 15000, required: false },
];

describe('normalizeCredits', () => {
  it('소수 크레딧 3000.5 -> 3000 (Math.floor 적용)', () => {
    expect(normalizeCredits(3000.5)).toBe(3000);
    expect(normalizeCredits(0.9)).toBe(0);
    expect(normalizeCredits(1234.99)).toBe(1234);
  });

  it('유효한 정수 크레딧은 그대로 반환', () => {
    expect(normalizeCredits(5000)).toBe(5000);
  });

  it('0 및 음수 크레딧은 0 반환', () => {
    expect(normalizeCredits(0)).toBe(0);
    expect(normalizeCredits(-100)).toBe(0);
    expect(normalizeCredits(-3000.5)).toBe(0);
  });

  it('NaN 및 무한대(Infinity)는 0 반환', () => {
    expect(normalizeCredits(NaN)).toBe(0);
    expect(normalizeCredits(Infinity)).toBe(0);
    expect(normalizeCredits(-Infinity)).toBe(0);
  });

  it("문자열 4종('3000', ' 3000.5 ', 'abc', '') -> 3000/3000/0/0 및 Number('3000') 일치 단언", () => {
    expect(normalizeCredits('3000')).toBe(3000);
    expect(normalizeCredits(' 3000.5 ')).toBe(3000);
    expect(normalizeCredits('abc')).toBe(0);
    expect(normalizeCredits('')).toBe(0);
    expect(normalizeCredits('3000')).toBe(Number('3000'));
  });

  it('기타 비숫자 타입(null, undefined, 객체 등)은 0 반환', () => {
    expect(normalizeCredits(null)).toBe(0);
    expect(normalizeCredits(undefined)).toBe(0);
    expect(normalizeCredits({})).toBe(0);
    expect(normalizeCredits([1000])).toBe(0);
    expect(normalizeCredits(true)).toBe(0);
  });
});

describe('computeSubscriptionTotal', () => {
  it('기본 모듈 선택 시 정가 계산 (할인율 0%)', () => {
    const res = computeSubscriptionTotal(TEST_MODULES, { core: true });
    expect(res.basePrice).toBe(10000);
    expect(res.discountRate).toBe(0);
    expect(res.discountAmount).toBe(0);
    expect(res.discountedPrice).toBe(10000);
    expect(res.appliedCredits).toBe(0);
    expect(res.creditsApplied).toBe(0);
    expect(res.finalPrice).toBe(10000);
    expect(res.invalidModules).toEqual([]);
  });

  it('선택 모듈 3개 이상 시 10% 할인율 적용', () => {
    // core(10000, req) + scm(20000) + production(25000) + sales(20000) = 75000
    // optional 3개 -> 10% 할인 (7500원) -> 67500원
    const res = computeSubscriptionTotal(TEST_MODULES, { core: true, scm: true, production: true, sales: true });
    expect(res.basePrice).toBe(75000);
    expect(res.discountRate).toBe(0.10);
    expect(res.discountAmount).toBe(7500);
    expect(res.discountedPrice).toBe(67500);
    expect(res.finalPrice).toBe(67500);
  });

  it('선택 모듈 6개 이상 시 25% 할인율 적용', () => {
    const res = computeSubscriptionTotal(TEST_MODULES, {
      core: true, scm: true, production: true, sales: true, finance: true, hr: true, approval: true,
    });
    expect(res.discountRate).toBe(0.25);
  });

  it('소수 크레딧 3000.5 -> 3000 적용 및 creditsApplied 포함 확인', () => {
    const res = computeSubscriptionTotal(TEST_MODULES, { core: true }, 3000.5);
    expect(res.appliedCredits).toBe(3000);
    expect(res.creditsApplied).toBe(3000);
    expect(res.finalPrice).toBe(7000);
  });

  it('문자열(숫자/비숫자)/음수/NaN 크레딧 적용 확인', () => {
    // 숫자 문자열 '5000' -> 5000 크레딧 정상 반영
    const resNumStr = computeSubscriptionTotal(TEST_MODULES, { core: true }, '5000');
    expect(resNumStr.appliedCredits).toBe(5000);
    expect(resNumStr.finalPrice).toBe(5000);

    // 비숫자 문자열 'abc' -> 0 차감
    const resStr = computeSubscriptionTotal(TEST_MODULES, { core: true }, 'abc');
    expect(resStr.appliedCredits).toBe(0);
    expect(resStr.finalPrice).toBe(10000);

    const resNeg = computeSubscriptionTotal(TEST_MODULES, { core: true }, -2000);
    expect(resNeg.appliedCredits).toBe(0);
    expect(resNeg.finalPrice).toBe(10000);

    const resNan = computeSubscriptionTotal(TEST_MODULES, { core: true }, NaN);
    expect(resNan.appliedCredits).toBe(0);
    expect(resNan.finalPrice).toBe(10000);
  });

  it('{ constructor: true } 입력 -> throw 없이 invalidModules=[\'constructor\'] 및 금액은 유효 모듈만 계산', () => {
    const resConstructor = computeSubscriptionTotal(TEST_MODULES, { constructor: true } as any);
    expect(resConstructor.invalidModules).toEqual(['constructor']);
    expect(resConstructor.basePrice).toBe(0);
    expect(resConstructor.finalPrice).toBe(0);

    const resMixed = computeSubscriptionTotal(TEST_MODULES, {
      core: true, constructor: true, toString: true, unknown_mod: true,
    } as any);
    expect(resMixed.invalidModules).toEqual(['constructor', 'toString', 'unknown_mod']);
    expect(resMixed.basePrice).toBe(10000);
    expect(resMixed.finalPrice).toBe(10000);
  });

  it('전액 충당 시 0 반환', () => {
    // 10,000원 금액에 15,000 크레딧 전달 -> 10,000원 적용 후 finalPrice는 0 반환
    const res = computeSubscriptionTotal(TEST_MODULES, { core: true }, 15000);
    expect(res.discountedPrice).toBe(10000);
    expect(res.appliedCredits).toBe(10000);
    expect(res.creditsApplied).toBe(10000);
    expect(res.finalPrice).toBe(0);
  });

  it('NaN 가격 모듈 -> throw 없이 invalid: true, invalidReason: INVALID_PRICE, 금액 0 반환', () => {
    const badModules: SubscriptionPricingModule[] = [{ id: 'core', price: NaN, required: true }];
    expect(() => {
      const res = computeSubscriptionTotal(badModules, { core: true });
      expect(res.invalid).toBe(true);
      expect(res.invalidReason).toBe('INVALID_PRICE');
      expect(res.basePrice).toBe(0);
      expect(res.finalPrice).toBe(0);
      expect(res.creditsApplied).toBe(0);
    }).not.toThrow();
  });

  it('discountCore=101로 인한 음수 가격 모듈 -> throw 없이 invalid: true, invalidReason: INVALID_PRICE', () => {
    const badModules: SubscriptionPricingModule[] = [{ id: 'core', price: -100, required: true }];
    expect(() => {
      const res = computeSubscriptionTotal(badModules, { core: true });
      expect(res.invalid).toBe(true);
      expect(res.invalidReason).toBe('INVALID_PRICE');
      expect(res.finalPrice).toBe(0);
    }).not.toThrow();
  });

  it('priceCore=1e308 + priceScm=1e308 두 모듈 -> throw 없이 invalid: true, invalidReason: AMOUNT_OVERFLOW', () => {
    const overflowModules: SubscriptionPricingModule[] = [
      { id: 'core', price: 1e308, required: true }, { id: 'scm', price: 1e308, required: false },
    ];
    expect(() => {
      const res = computeSubscriptionTotal(overflowModules, { core: true, scm: true });
      expect(res.invalid).toBe(true);
      expect(res.invalidReason).toBe('AMOUNT_OVERFLOW');
      expect(res.finalPrice).toBe(0);
    }).not.toThrow();
  });

  it('null selectedModules -> throw 없이 invalid: true, invalidReason: INVALID_SELECTION', () => {
    expect(() => {
      const res = computeSubscriptionTotal(TEST_MODULES, null as any);
      expect(res.invalid).toBe(true);
      expect(res.invalidReason).toBe('INVALID_SELECTION');
      expect(res.finalPrice).toBe(0);
    }).not.toThrow();
  });

  it('modules = [null, undefined] -> not.toThrow(), invalid: false, 금액 0', () => {
    expect(() => {
      const res = computeSubscriptionTotal([null as any, undefined as any], { core: true });
      expect(res.invalid).toBe(false);
      expect(res.finalPrice).toBe(0);
    }).not.toThrow();
  });

  it('computeSubscriptionTotal({} as any, {}) -> not.toThrow()', () => {
    expect(() => {
      computeSubscriptionTotal({} as any, {});
    }).not.toThrow();
  });

  it('Object.create({core:true}) 상속 키 전달 시 core 미선택 (basePrice 0)', () => {
    const protoInherited = Object.create({ core: true });
    const res = computeSubscriptionTotal(TEST_MODULES, protoInherited);
    expect(res.basePrice).toBe(0);
    expect(res.finalPrice).toBe(0);
  });
});
