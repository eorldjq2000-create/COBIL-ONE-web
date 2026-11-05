import { ADDON_CATALOG } from '@/lib/subscription/moduleCatalog';

export interface AddonNormalizationParams {
  selectedModules?: Record<string, any>;
  addonQuantities?: Record<string, any>;
  activeModules?: Record<string, any>;
  pricingConfig?: Record<string, any>;
}

export interface AddonNormalizationResult {
  addonQuantities: Record<string, number>;
  addonAmount: number;
  selectedModules: Record<string, any>;
}

export function normalizeAndSumAddons(params: AddonNormalizationParams): AddonNormalizationResult {
  const selected: Record<string, any> = { ...(params.selectedModules || {}) };
  const rawAddonMap: Record<string, any> = params.addonQuantities || {};
  const activeMods: Record<string, any> = params.activeModules || {};
  const pricing: Record<string, any> = params.pricingConfig || {};

  const addonQuantitiesMap: Record<string, number> = {};
  let addonAmount = 0;

  for (const addon of ADDON_CATALOG) {
    const sel = selected[addon.id];
    const wasActive = activeMods[addon.id]?.status === 'ACTIVE';
    const oldQty = wasActive ? Math.max(1, Number(activeMods[addon.id]?.qty || 1)) : 0;

    // 명시적 false 이면 제외 (해지)
    if (sel === false) {
      selected[addon.id] = false;
      continue;
    }

    const isSelected = Boolean(sel);
    // 선택에 없고(sel === undefined) 명시 false 도 아닌데 ACTIVE 옵션인 경우 비일할 유지 합산
    const shouldRetainActive = !isSelected && sel === undefined && wasActive;

    if (isSelected || shouldRetainActive) {
      let rawQ: number;
      if (typeof rawAddonMap[addon.id] === 'number') {
        rawQ = rawAddonMap[addon.id];
      } else if (typeof sel === 'number') {
        rawQ = sel;
      } else if (typeof sel === 'object' && sel !== null && 'qty' in sel) {
        rawQ = Number((sel as { qty?: unknown }).qty);
      } else if (sel === true) {
        // ACTIVE qty3 옵션을 껐다 켜면 양쪽 3개
        rawQ = wasActive ? oldQty : 1;
      } else if (shouldRetainActive) {
        rawQ = oldQty;
      } else {
        rawQ = 1;
      }

      const qty = Math.min(50, Math.max(1, Math.floor(Number.isFinite(rawQ) && rawQ > 0 ? rawQ : 1)));
      addonQuantitiesMap[addon.id] = qty;
      selected[addon.id] = qty;

      const rawP = pricing[addon.priceKey];
      const unitP = typeof rawP === 'number' && Number.isFinite(rawP) && rawP >= 0 ? rawP : addon.price;
      addonAmount += unitP * qty;
    }
  }

  return {
    addonQuantities: addonQuantitiesMap,
    addonAmount,
    selectedModules: selected,
  };
}
