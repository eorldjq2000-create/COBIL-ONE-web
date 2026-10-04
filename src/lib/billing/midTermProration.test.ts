import { describe, it, expect } from 'vitest';
import { computeMidTermCharge, resolvePendingEndDate } from './midTermProration';
import { getSeatPriceKey } from './seatPolicy';

describe('midTermProration', () => {
  const modules = [
    { id: 'inventory', price: 10000 },
    { id: 'accounting', price: 20000 },
    { id: 'manager', price: 50000 }
  ];
  const allowed = new Set(['inventory', 'accounting', 'manager']);
  const pricingConfig = { seatPrice_inventory: 5000, seatPrice_accounting: 5000, seatPrice_manager: 10000 };
  
  it('(a) 남은 15일·delta 30000 → 15000', () => {
    const now = 0;
    // old = inventory (10000)
    // new = inventory (10000) + manager (30000) = 40000 -> wait, manager is 50000. Let's adjust price.
    // Let's use custom modules for this test
    const customModules = [
      { id: 'modA', price: 10000 },
      { id: 'modB', price: 30000 } // delta 30000
    ];
    const customAllowed = new Set(['modA', 'modB']);
    
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { modA: { status: 'ACTIVE' } }, moduleSeats: { modA: { extra: 0 } }
    };
    const selectedModules = { modA: true, modB: true };
    const res = computeMidTermCharge({
      companyData, selectedModules, extraSeats: {}, modules: customModules, allowed: customAllowed, newSeatAmount: 0, pricingConfig, now
    });
    
    expect(res).toEqual({
      midTerm: true,
      amount: 15000, // 30000 * 0.5 = 15000
      endDate: companyData.subscription_end_date,
      proratedFromMonthly: 40000
    });
  });

  it('(b) ACTIVE 아님 → midTerm false', () => {
    const companyData = {
      subscriptionStatus: 'INACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { inventory: { status: 'ACTIVE' } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { inventory: true, accounting: true }, extraSeats: {}, modules, allowed, newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({ midTerm: false });
  });

  it('(c) 같은 구성 → false', () => {
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { inventory: { status: 'ACTIVE' } }, moduleSeats: { inventory: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { inventory: true }, extraSeats: {}, modules, allowed, newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({ midTerm: false });
  });

  it('(d) 남은 0.5일 → false', () => {
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(12 * 60 * 60 * 1000),
      activeModules: { inventory: { status: 'ACTIVE' } }, moduleSeats: { inventory: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { inventory: true, accounting: true }, extraSeats: {}, modules, allowed, newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({ midTerm: false });
  });

  it('(e) delta <= 0 → MIDTERM_DOWNGRADE', () => {
    const customModules = [
      { id: 'modA', price: 40000 },
      { id: 'modB', price: 10000 }
    ];
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { modA: { status: 'ACTIVE' } }, moduleSeats: { modA: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { modB: true }, extraSeats: {}, modules: customModules, allowed: new Set(['modA', 'modB']), newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({ midTerm: true, error: 'MIDTERM_DOWNGRADE' });
  });

  it('(f) 결과가 100 미만이면 100', () => {
    const customModules = [
      { id: 'modA', price: 10000 },
      { id: 'modB', price: 100 } // delta 100
    ];
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { modA: { status: 'ACTIVE' } }, moduleSeats: { modA: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { modA: true, modB: true }, extraSeats: {}, modules: customModules, allowed: new Set(['modA', 'modB']), newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({
      midTerm: true,
      amount: 100, // 100 * 0.5 = 50 -> min 100
      endDate: companyData.subscription_end_date,
      proratedFromMonthly: 10100
    });
  });

  it('(g) 남은 45일이면 비율 1 → delta 전액', () => {
    const customModules = [
      { id: 'modA', price: 10000 },
      { id: 'modB', price: 30000 } // delta 30000
    ];
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(45 * 24 * 60 * 60 * 1000),
      activeModules: { modA: { status: 'ACTIVE' } }, moduleSeats: { modA: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { modA: true, modB: true }, extraSeats: {}, modules: customModules, allowed: new Set(['modA', 'modB']), newSeatAmount: 0, pricingConfig, now: 0
    });
    expect(res).toEqual({
      midTerm: true,
      amount: 30000,
      endDate: companyData.subscription_end_date,
      proratedFromMonthly: 40000
    });
  });

  it('(h) 좌석만 1개 추가(모듈 동일) → 좌석 단가×남은비율', () => {
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { inventory: { status: 'ACTIVE' } }, moduleSeats: { inventory: { extra: 0 } }
    };
    const res = computeMidTermCharge({
      companyData, selectedModules: { inventory: true }, extraSeats: { inventory: 1 }, modules, allowed, newSeatAmount: 5000, pricingConfig, now: 0
    });
    expect(res).toEqual({
      midTerm: true,
      amount: 2500, // delta = 5000. 15 days = 2500
      endDate: companyData.subscription_end_date,
      proratedFromMonthly: 15000 // 10000 + 5000
    });
  });

  it('(j) extraUnitPrice 없으면 getSeatPriceKey(scm) 단가로 기존 좌석 월액 계산', () => {
    const companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(15 * 24 * 60 * 60 * 1000),
      activeModules: { scm: { status: 'ACTIVE' } }, moduleSeats: { scm: { extra: 2 } }
    };
    const mods = [{ id: 'scm', price: 10000 }];
    const cfg = { [getSeatPriceKey('scm')]: 7000 };
    const res = computeMidTermCharge({
      companyData, selectedModules: { scm: true }, extraSeats: { scm: 3 }, modules: mods, allowed: new Set(['scm']), newSeatAmount: 21000, pricingConfig: cfg, now: 0
    });
    expect(res).toEqual({
      midTerm: true,
      amount: 3500, // old = 10000 + 14000, new = 10000 + 21000 → delta 7000 × 0.5
      endDate: companyData.subscription_end_date,
      proratedFromMonthly: 31000
    });
  });
  describe('resolvePendingEndDate', () => {
    it('(i) resolvePendingEndDate: mid_term 없음·과거 날짜·잘못된 문자열 → null, 정상 → Date', () => {
      const now = 1000;
      expect(resolvePendingEndDate(null, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: false }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: new Date(now - 1000).toISOString() }, now)).toBeNull();
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: 'invalid-date' }, now)).toBeNull();
      
      const future = new Date(now + 10000);
      expect(resolvePendingEndDate({ mid_term: true, mid_term_end_date: future.toISOString() }, now)).toEqual(future);
    });
  });
});
