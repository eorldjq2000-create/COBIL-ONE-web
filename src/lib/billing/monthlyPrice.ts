import { MODULE_CATALOG, ADDON_CATALOG } from '../subscription/moduleCatalog';
import { computeSubscriptionTotal } from './subscriptionPricing';
import { MODULE_IDS, ModuleId, getSeatPriceKey } from './seatPolicy';

export function calculateExpectedRenewalAmount(
  companyData: Record<string, any>,
  pricingCfg: Record<string, any>
): number {
  const activeModules = companyData?.activeModules || {};
  const activeIds = MODULE_IDS.filter((m) => activeModules[m]?.status === 'ACTIVE');
  if (activeIds.length === 0) return 0;

  const modules = MODULE_CATALOG.map((def) => {
    const rawPrice = pricingCfg[def.priceKey];
    const base = typeof rawPrice === 'number' ? rawPrice : def.price;
    const rawDiscount = pricingCfg[def.discountKey];
    const discount = typeof rawDiscount === 'number' ? rawDiscount : 0;
    return { id: def.id, price: base * (1 - discount / 100), required: false };
  });

  const selectedMap: Record<string, boolean> = {};
  for (const m of activeIds) selectedMap[m] = true;

  const mSeats = (companyData.moduleSeats || {}) as Record<string, Record<string, any>>;
  let extraAmount = 0;
  for (const m of activeIds) {
    const extraCount = Number(mSeats[m]?.extra || 0);
    const unitPrice = Number(mSeats[m]?.extraUnitPrice ?? pricingCfg[getSeatPriceKey(m as ModuleId)] ?? 0);
    if (extraCount > 0 && unitPrice > 0) extraAmount += extraCount * unitPrice;
  }

  // ADDON-1: 연동 부가 옵션(홈택스, 은행 계좌 수량) 갱신 금액 합산
  let addonAmount = 0;
  for (const addon of ADDON_CATALOG) {
    const activeAddon = activeModules[addon.id];
    if (activeAddon?.status === 'ACTIVE') {
      const qty = Math.max(1, Number(activeAddon.qty || 1));
      const rawPrice = pricingCfg[addon.priceKey];
      const unitPrice = typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice >= 0
        ? rawPrice
        : addon.price;
      addonAmount += unitPrice * qty;
    }
  }

  const ALLOWED = new Set<string>(MODULE_CATALOG.map((m) => m.id));
  const subTotal = computeSubscriptionTotal(modules, selectedMap, 0, ALLOWED, extraAmount);
  return subTotal.finalPrice + addonAmount;
}
