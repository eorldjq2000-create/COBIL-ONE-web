import { describe, expect, it } from 'vitest';
import {
  MODULE_CATALOG,
  MODULE_IDS,
  ADDON_CATALOG,
  ADDON_IDS,
  getCatalogModule,
  isPurchasable,
  isAddonModule,
} from './moduleCatalog';

describe('moduleCatalog', () => {
  it('모듈 8종이 올바른 순서로 정의되어 있다', () => {
    const expectedOrder = [
      'core',
      'scm',
      'production',
      'sales',
      'finance',
      'hr',
      'approval',
      'qms',
    ];
    expect(MODULE_IDS).toEqual(expectedOrder);
    expect(MODULE_CATALOG.map((m) => m.id)).toEqual(expectedOrder);
    expect(MODULE_CATALOG).toHaveLength(8);
  });

  it('가격 폴백 및 키 매핑이 owns_source 값과 일치한다 (카드 18 B 판매 재개)', () => {
    const expected = {
      core: { price: 10000, priceKey: 'priceCore', discountKey: 'discountCore', sellable: true },
      scm: { price: 20000, priceKey: 'priceScm', discountKey: 'discountScm', sellable: true },
      production: { price: 25000, priceKey: 'priceProduction', discountKey: 'discountProduction', sellable: true },
      sales: { price: 20000, priceKey: 'priceSales', discountKey: 'discountSales', sellable: true },
      finance: { price: 30000, priceKey: 'priceFinance', discountKey: 'discountFinance', sellable: true },
      hr: { price: 20000, priceKey: 'priceHr', discountKey: 'discountHr', sellable: true },
      approval: { price: 15000, priceKey: 'priceApproval', discountKey: 'discountApproval', sellable: true },
      qms: { price: 25000, priceKey: 'priceQms', discountKey: 'discountQms', sellable: true },
    };

    for (const [id, expectedData] of Object.entries(expected)) {
      const module = getCatalogModule(id);
      expect(module).toBeDefined();
      expect(module?.price).toBe(expectedData.price);
      expect(module?.priceKey).toBe(expectedData.priceKey);
      expect(module?.discountKey).toBe(expectedData.discountKey);
      expect(module?.sellable).toBe(expectedData.sellable);
    }
  });

  it('ADDON-1: 연동 옵션 2종 카탈로그 정의 및 회계 모듈 종속성 검증', () => {
    expect(ADDON_IDS).toEqual(['addon_hometax', 'addon_bank']);
    expect(ADDON_CATALOG).toHaveLength(2);

    const hometax = getCatalogModule('addon_hometax');
    expect(hometax).toBeDefined();
    expect(hometax?.kind).toBe('ADDON');
    expect(hometax?.price).toBe(40000);
    expect(hometax?.priceKey).toBe('addon_hometax_monthly');
    expect(hometax?.unit).toBe('COMPANY');

    const bank = getCatalogModule('addon_bank');
    expect(bank).toBeDefined();
    expect(bank?.kind).toBe('ADDON');
    expect(bank?.price).toBe(7000);
    expect(bank?.priceKey).toBe('addon_bank_monthly_per_account');
    expect(bank?.unit).toBe('ACCOUNT');

    expect(isAddonModule('addon_hometax')).toBe(true);
    expect(isAddonModule('addon_bank')).toBe(true);
    expect(isAddonModule('core')).toBe(false);

    // 회계 모듈 없이는 단독 구매 불가
    expect(isPurchasable('addon_hometax')).toBe(false);
    expect(isPurchasable('addon_hometax', {})).toBe(false);
    // 회계 모듈이 활성 상태면 구매 가능
    expect(isPurchasable('addon_hometax', { finance: { status: 'ACTIVE' } })).toBe(true);
    expect(isPurchasable('addon_bank', { finance: { status: 'TRIAL' } })).toBe(true);
    // 이번 선택에 회계 모듈이 포함되어 있으면 구매 가능
    expect(isPurchasable('addon_hometax', {}, { finance: true })).toBe(true);
  });

  it('isPurchasable 판정: (scm, 없음)=true, (qms, 없음)=true, (core, 없음)=true (카드 18 B 판매 재개)', () => {
    expect(isPurchasable('scm')).toBe(true);
    expect(isPurchasable('scm', {})).toBe(true);
    expect(isPurchasable('scm', { scm: { status: 'ACTIVE' } })).toBe(true);
    expect(isPurchasable('scm', { scm: { status: 'TRIAL' } })).toBe(true);
    expect(isPurchasable('scm', { scm: { status: 'EXPIRED' } })).toBe(true);

    expect(isPurchasable('qms')).toBe(true);
    expect(isPurchasable('qms', {})).toBe(true);
    expect(isPurchasable('qms', { qms: { status: 'ACTIVE' } })).toBe(true);

    expect(isPurchasable('core')).toBe(true);
    expect(isPurchasable('core', {})).toBe(true);

    expect(isPurchasable('unknown_module')).toBe(false);
  });
});
