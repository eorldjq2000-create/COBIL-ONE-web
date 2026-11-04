import { toKstDate } from '@/lib/kst';
import {
  CompanyRevenueRecord,
  PaymentRecord,
  RefundRecord,
  PricingTable,
  MonthKstRange,
  ModuleRevenueDetail,
} from './types';
import { REVENUE_MODULE_IDS, DEFAULT_MODULE_PRICES } from './constants';
import { isDateInKstMonth } from './dateHelpers';

export * from './dateHelpers';

function getPrice(mod: string, pricing?: PricingTable): number {
  const cap = mod.charAt(0).toUpperCase() + mod.slice(1);
  return Number(pricing?.[`price${cap}`] ?? DEFAULT_MODULE_PRICES[`price${cap}`] ?? 30000);
}

function getSeatPrice(mod: string, pricing?: PricingTable): number {
  const cap = mod.charAt(0).toUpperCase() + mod.slice(1);
  return Number(pricing?.[`seatPrice${cap}`] ?? DEFAULT_MODULE_PRICES.seatPriceDefault ?? 10000);
}

export function getCompanyActiveModules(comp: CompanyRevenueRecord): string[] {
  if (Array.isArray(comp.activeModules)) {
    return comp.activeModules.filter((m) => REVENUE_MODULE_IDS.includes(m as any));
  }
  if (comp.activeModules && typeof comp.activeModules === 'object') {
    return Object.keys(comp.activeModules).filter((k) => {
      if (!REVENUE_MODULE_IDS.includes(k as any)) return false;
      const v = (comp.activeModules as any)[k];
      return v === true || v?.status === 'ACTIVE' || v?.status === 'TRIAL';
    });
  }
  return [];
}

export function calculateCompanyMrr(comp: CompanyRevenueRecord, pricing?: PricingTable): number {
  if (comp.subscriptionStatus !== 'ACTIVE') return 0;
  const mods = getCompanyActiveModules(comp);
  if (mods.length === 0) return 0;

  let total = 0;
  for (const m of mods) {
    total += getPrice(m, pricing);
    const extra = Number(comp.moduleSeats?.[m]?.extra || 0);
    if (extra > 0) total += extra * getSeatPrice(m, pricing);
  }

  const cycle = String(comp.billingCycle || 'MONTHLY').toUpperCase();
  return (cycle === 'YEARLY' || cycle === 'ANNUAL') ? Math.round(total / 12) : Math.round(total);
}

export function calculateMonthlyNetRevenue(
  payments: PaymentRecord[],
  refunds: RefundRecord[],
  range: MonthKstRange
): { gross_revenue: number; refund_amount: number; refund_count: number; net_revenue: number } {
  let gross = 0;
  for (const p of payments) {
    if ((p.status === 'success' || p.status === 'paid') && isDateInKstMonth(p.paid_at || p.created_at, range)) {
      gross += Math.round(Number(p.amount) || 0);
    }
  }

  let refundAmt = 0;
  let refundCnt = 0;
  for (const r of refunds) {
    if ((r.status === 'approved' || r.status === 'completed') && isDateInKstMonth(r.refunded_at || r.created_at, range)) {
      refundAmt += Math.round(Number(r.amount) || 0);
      refundCnt += 1;
    }
  }

  return { gross_revenue: gross, refund_amount: refundAmt, refund_count: refundCnt, net_revenue: gross - refundAmt };
}

export function calculateMrrMovement(
  prevMrrs: Map<string, number>,
  currMrrs: Map<string, number>
): { new_mrr: number; expansion_mrr: number; contraction_mrr: number; churned_mrr: number; net_new_mrr: number } {
  let [newM, expM, conM, chuM] = [0, 0, 0, 0];
  const keys = new Set([...prevMrrs.keys(), ...currMrrs.keys()]);

  for (const k of keys) {
    const p = prevMrrs.get(k) || 0;
    const c = currMrrs.get(k) || 0;
    if (p === 0 && c > 0) newM += c;
    else if (p > 0 && c > p) expM += (c - p);
    else if (p > 0 && c > 0 && c < p) conM += (p - c);
    else if (p > 0 && c === 0) chuM += p;
  }
  return { new_mrr: newM, expansion_mrr: expM, contraction_mrr: conM, churned_mrr: chuM, net_new_mrr: newM + expM - conM - chuM };
}

export function calculateChurnRate(churnedCount: number, prevActiveCount: number): number {
  if (prevActiveCount <= 0) return 0;
  return Number(((churnedCount / prevActiveCount) * 100).toFixed(2));
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function calculateTrialConversion(
  companies: CompanyRevenueRecord[],
  range: MonthKstRange
): { trial_ended_count: number; trial_converted_count: number; trial_conversion_rate: number } {
  let ended = 0;
  let converted = 0;

  for (const c of companies) {
    const end = toKstDate(c.trial_ends_at);
    if (!end || !isDateInKstMonth(end, range)) continue;
    ended += 1;
    const paid = toKstDate(c.first_paid_at);
    if (paid) {
      const diff = paid.getTime() - end.getTime();
      if (diff >= 0 && diff <= THIRTY_DAYS_MS) converted += 1;
    }
  }
  const rate = ended > 0 ? Number(((converted / ended) * 100).toFixed(2)) : 0;
  return { trial_ended_count: ended, trial_converted_count: converted, trial_conversion_rate: rate };
}

export function calculateModuleBreakdown(
  payments: PaymentRecord[],
  companies: CompanyRevenueRecord[],
  pricing: PricingTable | undefined,
  range: MonthKstRange
): Record<string, ModuleRevenueDetail> {
  const result: Record<string, ModuleRevenueDetail> = {};
  for (const m of REVENUE_MODULE_IDS) result[m] = { revenue: 0, mrr: 0, active_count: 0 };

  for (const comp of companies) {
    if (comp.subscriptionStatus !== 'ACTIVE') continue;
    const mods = getCompanyActiveModules(comp);
    const mrr = calculateCompanyMrr(comp, pricing);
    const perMod = mods.length > 0 ? Math.round(mrr / mods.length) : 0;
    for (const m of mods) {
      if (!result[m]) result[m] = { revenue: 0, mrr: 0, active_count: 0 };
      result[m].active_count += 1;
      result[m].mrr += perMod;
    }
  }

  for (const p of payments) {
    if (!(p.status === 'success' || p.status === 'paid') || !isDateInKstMonth(p.paid_at || p.created_at, range)) continue;
    const mods = (p.purchased_modules || []).filter((m) => REVENUE_MODULE_IDS.includes(m as any));
    const amt = Math.round(Number(p.amount) || 0);
    if (mods.length === 0) {
      if (result.core) result.core.revenue += amt;
    } else {
      const per = Math.round(amt / mods.length);
      for (const m of mods) {
        if (!result[m]) result[m] = { revenue: 0, mrr: 0, active_count: 0 };
        result[m].revenue += per;
      }
    }
  }
  return result;
}
