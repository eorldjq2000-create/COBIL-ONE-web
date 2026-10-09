export interface PricingFieldLimit {
  readonly min: number;
  readonly max: number;
  readonly default: number | null;
}

export interface FeaturePricingLimitDef {
  readonly charging_enabled: { readonly default: boolean };
  readonly fields: Record<string, PricingFieldLimit>;
}

export const usagePricingLimits = {
  waybill_issue: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: null },
      coins_per_extra: { min: 1, max: 1_000, default: null },
    },
  },
  parcel_tracking: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: null },
      coins_per_extra: { min: 1, max: 1_000, default: null },
    },
  },
  parcel_tracking_manual: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: null },
      coins_per_extra: { min: 1, max: 1_000, default: null },
    },
  },
  tax_invoice: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: null },
      coins_per_extra: { min: 1, max: 1_000, default: null },
    },
  },
  doc_ai: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 100_000, default: 300 },
      coins_per_extra: { min: 1, max: 100, default: 1 },
    },
  },
  doc_ai_convert: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: 1000 },
      coins_per_extra: { min: 1, max: 100, default: 1 },
    },
  },
  trade_doc: {
    charging_enabled: { default: false },
    fields: {
      coins_per_doc: { min: 1, max: 1_000, default: 10 },
      page_limit: { min: 1, max: 100, default: 20 },
      extra_page_coins: { min: 0, max: 100, default: 1 },
      free_trial_docs: { min: 0, max: 1_000, default: 10 },
    },
  },
  sms_driver: {
    charging_enabled: { default: false },
    fields: {
      included_per_month: { min: 0, max: 1_000_000, default: null },
      coins_per_extra: { min: 1, max: 1_000, default: null },
    },
  },
} as const;

export interface IncludedMonthlyPricing {
  charging_enabled: boolean;
  included_per_month: number | null;
  coins_per_extra: number;
}

export interface TradeDocPricing {
  charging_enabled: boolean;
  coins_per_doc: number;
  page_limit: number;
  extra_page_coins: number;
  free_trial_docs: number;
}

export interface ClampedUsagePricing {
  waybill_issue: IncludedMonthlyPricing;
  parcel_tracking: IncludedMonthlyPricing;
  parcel_tracking_manual: IncludedMonthlyPricing;
  tax_invoice: IncludedMonthlyPricing;
  doc_ai: IncludedMonthlyPricing;
  doc_ai_convert: IncludedMonthlyPricing;
  trade_doc: TradeDocPricing;
  sms_driver: IncludedMonthlyPricing;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number;
function clampInt(val: unknown, min: number, max: number, fallback: number | null): number | null;
function clampInt(val: unknown, min: number, max: number, fallback: number | null): number | null {
  if (typeof val !== 'number' || !Number.isInteger(val)) return fallback;
  if (val < min || val > max) return fallback;
  return val;
}

function clampIncludedMonthly(raw: any, def: FeaturePricingLimitDef): IncludedMonthlyPricing {
  const isObj = Boolean(raw && typeof raw === 'object');
  const charging_enabled = Boolean(isObj && raw.charging_enabled === true);
  const f = def.fields;
  return {
    charging_enabled,
    included_per_month: clampInt(isObj ? raw.included_per_month : undefined, f.included_per_month.min, f.included_per_month.max, f.included_per_month.default),
    coins_per_extra: clampInt(isObj ? raw.coins_per_extra : undefined, f.coins_per_extra.min, f.coins_per_extra.max, f.coins_per_extra.default) as any,
  };
}

function clampTradeDoc(raw: any, def: FeaturePricingLimitDef): TradeDocPricing {
  const isObj = Boolean(raw && typeof raw === 'object');
  const charging_enabled = Boolean(isObj && raw.charging_enabled === true);
  const f = def.fields;
  return {
    charging_enabled,
    coins_per_doc: clampInt(isObj ? raw.coins_per_doc : undefined, f.coins_per_doc.min, f.coins_per_doc.max, f.coins_per_doc.default as number),
    page_limit: clampInt(isObj ? raw.page_limit : undefined, f.page_limit.min, f.page_limit.max, f.page_limit.default as number),
    extra_page_coins: clampInt(isObj ? raw.extra_page_coins : undefined, f.extra_page_coins.min, f.extra_page_coins.max, f.extra_page_coins.default as number),
    free_trial_docs: clampInt(isObj ? raw.free_trial_docs : undefined, f.free_trial_docs.min, f.free_trial_docs.max, f.free_trial_docs.default as number),
  };
}

export function clampUsagePricing(raw?: Record<string, any> | null): ClampedUsagePricing {
  const data = raw && typeof raw === 'object' ? raw : {};
  const trackingRaw = data.parcel_tracking;
  const manualRaw = data.parcel_tracking_manual ?? trackingRaw;

  return {
    waybill_issue: clampIncludedMonthly(data.waybill_issue, usagePricingLimits.waybill_issue),
    parcel_tracking: clampIncludedMonthly(trackingRaw, usagePricingLimits.parcel_tracking),
    parcel_tracking_manual: clampIncludedMonthly(manualRaw, usagePricingLimits.parcel_tracking_manual),
    tax_invoice: clampIncludedMonthly(data.tax_invoice, usagePricingLimits.tax_invoice),
    doc_ai: clampIncludedMonthly(data.doc_ai, usagePricingLimits.doc_ai),
    doc_ai_convert: clampIncludedMonthly(data.doc_ai_convert, usagePricingLimits.doc_ai_convert),
    trade_doc: clampTradeDoc(data.trade_doc, usagePricingLimits.trade_doc),
    sms_driver: clampIncludedMonthly(data.sms_driver, usagePricingLimits.sms_driver),
  };
}
