import { MODULE_CATALOG } from '@/lib/subscription/moduleCatalog';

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

export type PublicModulePrice = {
  id: string;
  name: string;
  price: number;
  includedSeats: number;
  extraSeatPrice: number;
};

export type PublicSiteConfigFull = PublicSiteConfig & {
  modules: PublicModulePrice[];
  fromPrice: number;
};

function num(v: unknown, ok: (n: number) => boolean, fb: number): number {
  return typeof v === 'number' && Number.isFinite(v) && ok(v) ? v : fb;
}

function sellableModules(p: Record<string, unknown>): PublicModulePrice[] {
  return MODULE_CATALOG.filter((m) => m.sellable).map((m) => {
    const suffix = m.priceKey.replace(/^price/, '');
    const base = num(p[m.priceKey], (n) => n > 0, m.price);
    const discount = num(p[m.discountKey], (n) => n >= 0 && n <= 100, 0);
    const calc = Math.floor(base * (1 - discount / 100));
    return {
      id: m.id,
      name: m.name,
      price: calc >= 1 ? calc : m.price,
      includedSeats: Math.floor(num(p[`seatIncluded${suffix}`], (n) => n >= 0, 5)),
      extraSeatPrice: Math.floor(num(p[`seatPrice${suffix}`], (n) => n >= 0, 0)),
    };
  });
}

function withModules(base: PublicSiteConfig, modules: PublicModulePrice[]): PublicSiteConfigFull {
  return { ...base, modules, fromPrice: Math.min(...modules.map((m) => m.price)) };
}

export const PUBLIC_SITE_CONFIG_FALLBACK: PublicSiteConfigFull = withModules(
  SITE_CONFIG_FALLBACK,
  sellableModules({})
);

// buildSiteConfig 는 기존 테스트(toEqual({corePrice}))를 위해 그대로 두고, 공개 API 는 이 확장판을 쓴다.
export function buildPublicSiteConfig(pricing: unknown): PublicSiteConfigFull {
  if (typeof pricing !== 'object' || pricing === null) {
    return { ...PUBLIC_SITE_CONFIG_FALLBACK };
  }
  return withModules(buildSiteConfig(pricing), sellableModules(pricing as Record<string, unknown>));
}