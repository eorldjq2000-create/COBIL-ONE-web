import { describe, expect, it } from 'vitest';
import { computeMidTermCharge } from './midTermProration';
import { MODULE_CATALOG, MODULE_IDS } from '../subscription/moduleCatalog';

describe('computeMidTermCharge 부가 옵션 수량 검증', () => {
  const allowed = new Set<string>(MODULE_IDS);
  const now = Date.now();
  const endDate = new Date(now + 15 * 24 * 60 * 60 * 1000); // 15일 남음

  const companyData = {
    subscriptionStatus: 'ACTIVE',
    subscription_end_date: endDate,
    activeModules: {
      core: { status: 'ACTIVE' },
      addon_bank: { status: 'ACTIVE', qty: 3 },
    },
  };

  const modules = MODULE_CATALOG.map((m) => ({ id: m.id, price: m.price }));
  const pricingConfig = {
    priceCore: 10000,
    addon_bank_monthly_per_account: 7000,
  };

  it('기존 3계좌 보유 상태에서 addon_bank: true 로 전달해도 MIDTERM_DOWNGRADE 로 오판되지 않는다', () => {
    const res = computeMidTermCharge({
      companyData,
      selectedModules: { core: true, addon_bank: true },
      extraSeats: {},
      modules,
      allowed,
      newSeatAmount: 0,
      pricingConfig,
      now,
    });
    // 기존 3계좌와 동일하므로 변경 없음(midTerm: false) 또는 다운그레이드 아님
    expect(res).not.toHaveProperty('error', 'MIDTERM_DOWNGRADE');
  });

  it('addon_bank 수량이 50 초과로 요청되어도 상한 50 계좌 금액으로 제한 계산된다', () => {
    const resOver = computeMidTermCharge({
      companyData,
      selectedModules: { core: true, addon_bank: 99 },
      extraSeats: {},
      modules,
      allowed,
      newSeatAmount: 0,
      pricingConfig,
      now,
    });
    const res50 = computeMidTermCharge({
      companyData,
      selectedModules: { core: true, addon_bank: 50 },
      extraSeats: {},
      modules,
      allowed,
      newSeatAmount: 0,
      pricingConfig,
      now,
    });
    expect(resOver.midTerm).toBe(true);
    expect(res50.midTerm).toBe(true);
    if (resOver.midTerm && res50.midTerm && !('error' in resOver) && !('error' in res50)) {
      expect(resOver.amount).toBe(res50.amount);
    }
  });

  it('addon 수량이 Number.isFinite 양수가 아니면 throw 한다', () => {
    expect(() =>
      computeMidTermCharge({
        companyData,
        selectedModules: { core: true, addon_bank: { qty: 'abc' } },
        extraSeats: {},
        modules,
        allowed,
        newSeatAmount: 0,
        pricingConfig,
        now,
      })
    ).toThrow();

    expect(() =>
      computeMidTermCharge({
        companyData,
        selectedModules: { core: true, addon_bank: -5 },
        extraSeats: {},
        modules,
        allowed,
        newSeatAmount: 0,
        pricingConfig,
        now,
      })
    ).toThrow();
  });
});
