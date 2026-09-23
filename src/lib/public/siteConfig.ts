export type PublicSiteConfig = { corePrice: number };

export const SITE_CONFIG_FALLBACK: PublicSiteConfig = { corePrice: 10000 };

export function buildSiteConfig(pricing: unknown): PublicSiteConfig {
  if (typeof pricing !== 'object' || pricing === null) {
    return { ...SITE_CONFIG_FALLBACK };
  }

  const p = pricing as Record<string, unknown>;

  const rawPrice = p.priceCore;
  const priceCore =
    typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0
      ? rawPrice
      : 10000;

  const rawDiscount = p.discountCore;
  const discountCore =
    typeof rawDiscount === 'number' &&
    Number.isFinite(rawDiscount) &&
    rawDiscount >= 0 &&
    rawDiscount <= 100
      ? rawDiscount
      : 0;

  const calculated = Math.floor(priceCore * (1 - discountCore / 100));
  const corePrice = calculated >= 1 ? calculated : 10000;

  return { corePrice };
}
