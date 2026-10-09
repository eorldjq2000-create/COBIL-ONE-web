import type { UsageFeature } from './usageFeatures';
import type { ClampedUsagePricing, IncludedMonthlyPricing } from './usagePricingLimits';

export type UsageMode = 'COUNT_ONLY' | 'INCLUDED' | 'COIN' | 'TRIAL' | 'NEEDS_CONSENT';

export interface UsageCtx {
  cc: string;
  feature: UsageFeature;
  unitKey: string;
  uid: string;
  units?: number;
  chargeable?: boolean;
  basis?: number;
  consent?: boolean;
  pages?: number;
  ledgerStatus?: 'PROCESSING' | 'COMPLETED';
  now?: Date;
  trialDocUsed?: number;
}

export interface UsageResult {
  replay: boolean;
  mode: UsageMode;
  coins: number;
  month: string;
  ledgerId: string | null;
}

export interface UsagePlan {
  mode: UsageMode;
  units: number;
  includedUnits: number;
  chargedUnits: number;
  coins: number;
  includedAtMonth: number | null;
}

export interface PlanUsageMonthlyData {
  count?: number;
  included_used?: number;
  charged_units?: number;
  included_at_month?: number | null;
  trial_used?: number;
}

export type PlanUsageCtx = Partial<UsageCtx>;

export interface PlanUsageInput {
  feature: UsageFeature;
  pricing: ClampedUsagePricing;
  monthlyData?: PlanUsageMonthlyData | null;
  ctx?: PlanUsageCtx;
}

export function planUsage(input: PlanUsageInput): UsagePlan {
  const units = Math.max(1, Math.floor(input.ctx?.units ?? 1));

  if (input.ctx?.chargeable === false || input.feature === 'parcel_tracking') {
    return {
      mode: 'COUNT_ONLY',
      units,
      includedUnits: 0,
      chargedUnits: 0,
      coins: 0,
      includedAtMonth: input.monthlyData?.included_at_month ?? null,
    };
  }

  if (input.feature === 'trade_doc') {
    const tp = input.pricing.trade_doc;
    if (
      tp.charging_enabled !== true ||
      tp.coins_per_doc < 1 ||
      tp.page_limit < 1 ||
      tp.extra_page_coins < 0 ||
      tp.free_trial_docs < 0
    ) {
      return {
        mode: 'COUNT_ONLY',
        units,
        includedUnits: 0,
        chargedUnits: 0,
        coins: 0,
        includedAtMonth: null,
      };
    }

    const trialUsedLifetime = input.ctx?.trialDocUsed ?? 0;
    if (trialUsedLifetime < tp.free_trial_docs) {
      return {
        mode: 'TRIAL',
        units,
        includedUnits: 0,
        chargedUnits: 0,
        coins: 0,
        includedAtMonth: null,
      };
    }

    const pages = Math.max(1, Math.floor(input.ctx?.pages ?? 1));
    const extraPages = Math.max(0, pages - tp.page_limit);
    const coins = (tp.coins_per_doc + extraPages * tp.extra_page_coins) * units;
    return {
      mode: 'COIN',
      units,
      includedUnits: 0,
      chargedUnits: units,
      coins,
      includedAtMonth: null,
    };
  }

  const fp = input.pricing[input.feature] as IncludedMonthlyPricing;
  const recordedN = input.monthlyData?.included_at_month;
  const N = typeof recordedN === 'number' ? recordedN : fp.included_per_month;
  const includedAtMonth = typeof recordedN === 'number' ? recordedN : (fp.charging_enabled ? N : null);

  if (
    fp.charging_enabled !== true ||
    typeof N !== 'number' ||
    !Number.isInteger(N) ||
    N < 0 ||
    fp.coins_per_extra < 1
  ) {
    return {
      mode: 'COUNT_ONLY',
      units,
      includedUnits: 0,
      chargedUnits: 0,
      coins: 0,
      includedAtMonth: typeof recordedN === 'number' ? recordedN : null,
    };
  }

  let includedUnits: number;
  if (typeof input.ctx?.basis === 'number') {
    const basis = input.ctx.basis;
    if (basis <= N) {
      includedUnits = units;
    } else {
      const prevBasis = basis - units;
      includedUnits = Math.max(0, Math.min(units, N - prevBasis));
    }
  } else {
    const includedUsed = input.monthlyData?.included_used ?? 0;
    includedUnits = Math.max(0, Math.min(units, N - includedUsed));
  }

  const chargedUnits = units - includedUnits;
  const coins = chargedUnits * fp.coins_per_extra;

  if (input.feature === 'doc_ai_convert' && chargedUnits > 0 && input.ctx?.consent !== true) {
    return {
      mode: 'NEEDS_CONSENT',
      units,
      includedUnits,
      chargedUnits,
      coins,
      includedAtMonth,
    };
  }

  return {
    mode: chargedUnits === 0 ? 'INCLUDED' : 'COIN',
    units,
    includedUnits,
    chargedUnits,
    coins,
    includedAtMonth,
  };
}
