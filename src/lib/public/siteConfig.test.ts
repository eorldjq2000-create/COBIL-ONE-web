import { describe, expect, it } from 'vitest';
import { buildSiteConfig, SITE_CONFIG_FALLBACK } from './siteConfig';

describe('buildSiteConfig', () => {
  it('1. priceCore 12000, discountCore 10 -> corePrice 10800', () => {
    const config = buildSiteConfig({ priceCore: 12000, discountCore: 10 });
    expect(config).toEqual({ corePrice: 10800 });
  });

  it('2. 할인 없음 -> priceCore 그대로 유지', () => {
    const config = buildSiteConfig({ priceCore: 25000 });
    expect(config).toEqual({ corePrice: 25000 });
  });

  it('3. priceCore 음수, 문자열, NaN -> 10000', () => {
    expect(buildSiteConfig({ priceCore: -5000 })).toEqual({ corePrice: 10000 });
    expect(buildSiteConfig({ priceCore: '12000' })).toEqual({ corePrice: 10000 });
    expect(buildSiteConfig({ priceCore: Number.NaN })).toEqual({ corePrice: 10000 });
  });

  it('4. discountCore 150 -> 할인 0 적용', () => {
    const config = buildSiteConfig({ priceCore: 20000, discountCore: 150 });
    expect(config).toEqual({ corePrice: 20000 });
  });

  it('5. discountCore 100 -> 결과 0 -> 10000', () => {
    const config = buildSiteConfig({ priceCore: 20000, discountCore: 100 });
    expect(config).toEqual({ corePrice: 10000 });
  });

  it('6. null, undefined, 문자열 등 비객체 -> SITE_CONFIG_FALLBACK', () => {
    expect(buildSiteConfig(null)).toEqual(SITE_CONFIG_FALLBACK);
    expect(buildSiteConfig(undefined)).toEqual(SITE_CONFIG_FALLBACK);
    expect(buildSiteConfig('x')).toEqual(SITE_CONFIG_FALLBACK);
    expect(buildSiteConfig(123)).toEqual(SITE_CONFIG_FALLBACK);
  });
});
