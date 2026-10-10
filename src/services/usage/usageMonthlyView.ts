import { isMonthId, inWindow } from '@/lib/usage/usageMonthWindow';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import type { ClampedUsagePricing } from '@/lib/usage/usagePricingLimits';
import { usageMonthlyRef } from './usageMonthly';
import { getUsagePricing } from './usagePricing';

export type UsageView = 'full' | 'tracking';

export interface UsageRow {
  count: number;
  refunded: number;
  net: number;
  coins: number;
  included: number | null;
  coins_per_extra: number | null;
  charging: boolean;
}

export interface TrackingRow {
  count: number;
  included: number | null;
  coins_per_extra: number | null;
  charging: boolean;
  paid_lookups: number;
  paid_coins: number;
}

export interface UsageMonthlyView {
  view: UsageView;
  current_month: string;
  month: string;
  features: {
    waybill_issue?: UsageRow;
    tax_invoice?: UsageRow;
    parcel_tracking: TrackingRow;
  };
}

export class UsageViewError extends Error {
  readonly code = 'INVALID_MONTH' as const;
  constructor() {
    super('INVALID_MONTH');
    this.name = 'UsageViewError';
  }
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function buildRow(featureData: any, pricingDef: any): UsageRow {
  const m = featureData && typeof featureData === 'object' ? featureData : {};
  const p = pricingDef && typeof pricingDef === 'object' ? pricingDef : {};
  const rec = m.included_at_month;
  const N = typeof rec === 'number' ? rec : p.included_per_month;
  const charging =
    p.charging_enabled === true &&
    typeof N === 'number' &&
    Number.isInteger(N) &&
    N >= 0 &&
    typeof p.coins_per_extra === 'number' &&
    p.coins_per_extra >= 1;

  const count = num(m.count);
  const refunded = num(m.refunded);
  const net = Math.max(0, count - refunded);
  const coins = num(m.coins);
  const included = charging ? N : null;
  const coins_per_extra = charging ? p.coins_per_extra : null;

  return {
    count,
    refunded,
    net,
    coins,
    included,
    coins_per_extra,
    charging,
  };
}

export function buildUsageFeatures(
  view: UsageView,
  monthDoc: Record<string, any> | null,
  pricing: ClampedUsagePricing
): UsageMonthlyView['features'] {
  const doc = monthDoc && typeof monthDoc === 'object' ? monthDoc : {};
  const trackingPricing = pricing.parcel_tracking_manual ?? pricing.parcel_tracking;
  const trackingDoc = doc.parcel_tracking;
  const manualDoc = doc.parcel_tracking_manual;
  const rec = manualDoc?.included_at_month;
  const N = typeof rec === 'number' ? rec : trackingPricing.included_per_month;
  const charging =
    trackingPricing.charging_enabled === true &&
    typeof N === 'number' &&
    Number.isInteger(N) &&
    N >= 0 &&
    typeof trackingPricing.coins_per_extra === 'number' &&
    trackingPricing.coins_per_extra >= 1;

  const trackingRow: TrackingRow = {
    count: num(trackingDoc?.count),
    included: charging ? N : null,
    coins_per_extra: charging ? trackingPricing.coins_per_extra : null,
    charging,
    paid_lookups: Math.max(0, num(manualDoc?.count) - num(manualDoc?.refunded)),
    paid_coins: num(manualDoc?.coins),
  };

  if (view === 'tracking') {
    return {
      parcel_tracking: trackingRow,
    };
  }

  return {
    waybill_issue: buildRow(doc.waybill_issue, pricing.waybill_issue),
    tax_invoice: buildRow(doc.tax_invoice, pricing.tax_invoice),
    parcel_tracking: trackingRow,
  };
}

export async function readUsageMonthlyView(
  db: any,
  args: { cc: string; month: string | null; view: UsageView; nowMs: number }
): Promise<UsageMonthlyView> {
  const current = usageMonthId(new Date(args.nowMs));
  const month = args.month ?? current;

  if (!isMonthId(month) || !inWindow(month, current)) {
    throw new UsageViewError();
  }

  const monthSnap = await usageMonthlyRef(db, args.cc, month).get();
  const pricing = await getUsagePricing(db);
  const monthDoc = monthSnap && monthSnap.exists ? monthSnap.data() : null;

  return {
    view: args.view,
    current_month: current,
    month,
    features: buildUsageFeatures(args.view, monthDoc, pricing),
  };
}
