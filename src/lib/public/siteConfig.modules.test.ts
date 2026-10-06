import { describe, expect, it } from 'vitest';
import { buildPublicSiteConfig, buildSiteConfig, PUBLIC_SITE_CONFIG_FALLBACK } from './siteConfig';

const ids = (c: ReturnType<typeof buildPublicSiteConfig>) => c.modules.map((m) => m.id);

describe('buildPublicSiteConfig modules', () => {
  it('가격 문서 없음 -> 폴백', () => {
    expect(buildPublicSiteConfig(null)).toEqual(PUBLIC_SITE_CONFIG_FALLBACK);
    expect(PUBLIC_SITE_CONFIG_FALLBACK.corePrice).toBe(10000);
    expect(PUBLIC_SITE_CONFIG_FALLBACK.fromPrice).toBe(10000);
  });

  it('일부 필드 잘못됨 -> 그 모듈만 폴백', () => {
    const c = buildPublicSiteConfig({ priceSales: 'x', priceHr: 18000 });
    expect(c.modules.find((m) => m.id === 'sales')?.price).toBe(20000);
    expect(c.modules.find((m) => m.id === 'hr')?.price).toBe(18000);
  });

  it('할인·인원 반영', () => {
    const c = buildPublicSiteConfig({
      priceFinance: 40000,
      discountFinance: 25,
      seatIncludedFinance: 3,
      seatPriceFinance: 2000,
    });
    const f = c.modules.find((m) => m.id === 'finance');
    expect(f).toMatchObject({ price: 30000, includedSeats: 3, extraSeatPrice: 2000 });
    expect(c.modules.find((m) => m.id === 'hr')).toMatchObject({ includedSeats: 5, extraSeatPrice: 0 });
  });

  it('판매 재개 모듈(scm·qms) 포함 (카드 18 B)', () => {
    const c = buildPublicSiteConfig({ priceScm: 1, priceQms: 1 });
    expect(ids(c)).toContain('scm');
    expect(ids(c)).toContain('qms');
    expect(ids(c)).toContain('core');
  });

  it('fromPrice = 최저', () => {
    const c = buildPublicSiteConfig({ priceCore: 12000, priceApproval: 9000 });
    expect(c.fromPrice).toBe(9000);
  });

  it('corePrice 이전과 동일', () => {
    const p = { priceCore: 12000, discountCore: 10 };
    expect(buildPublicSiteConfig(p).corePrice).toBe(buildSiteConfig(p).corePrice);
    expect(buildPublicSiteConfig(p).corePrice).toBe(10800);
  });
});
