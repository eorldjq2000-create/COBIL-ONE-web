import { computeSubscriptionTotal, SubscriptionPricingModule } from './subscriptionPricing';
import { isSameModuleConfig } from './renewalEndDate';
import { getSeatPriceKey, MODULE_IDS, type ModuleId } from './seatPolicy';

export function computeMidTermCharge(params: {
  companyData: Record<string, unknown> | null | undefined;
  selectedModules: Record<string, unknown>;
  extraSeats: Record<string, unknown>;
  modules: SubscriptionPricingModule[];
  allowed: Set<string>;
  newSeatAmount: number;
  pricingConfig: Record<string, unknown>;
  now: number;
}): { midTerm: false } | { midTerm: true; amount: number; endDate: Date; proratedFromMonthly: number } | { midTerm: true; error: 'MIDTERM_DOWNGRADE' } {
  const { companyData, selectedModules, extraSeats, modules, allowed, newSeatAmount, pricingConfig, now } = params;

  if (!companyData || companyData.subscriptionStatus !== 'ACTIVE') {
    return { midTerm: false };
  }

  const end = companyData.subscription_end_date as any;
  const endDateMs = end && typeof end.toDate === 'function' ? end.toDate().getTime() : (end ? new Date(end).getTime() : 0);

  const remainingMs = endDateMs - now;
  if (remainingMs < 24 * 60 * 60 * 1000) {
    return { midTerm: false };
  }

  if (isSameModuleConfig(companyData, selectedModules, extraSeats)) {
    return { midTerm: false };
  }

  const activeMods = (companyData.activeModules || {}) as Record<string, any>;
  const moduleSeats = (companyData.moduleSeats || {}) as Record<string, any>;
  const oldSelectedMods: Record<string, boolean> = {};
  let oldSeatAmount = 0;

  for (const mId of Object.keys(activeMods)) {
    if (activeMods[mId]?.status === 'ACTIVE') {
      oldSelectedMods[mId] = true;
      const extra = moduleSeats[mId]?.extra || 0;
      if (extra > 0) {
        let unitPrice = 0;
        if (typeof moduleSeats[mId]?.extraUnitPrice === 'number') {
          unitPrice = moduleSeats[mId].extraUnitPrice;
        } else {
          const pKey = (MODULE_IDS as readonly string[]).includes(mId) ? getSeatPriceKey(mId as ModuleId) : null;
          if (pKey && typeof pricingConfig[pKey] === 'number') {
            unitPrice = pricingConfig[pKey] as number;
          }
        }
        oldSeatAmount += extra * unitPrice;
      }
    }
  }

  const oldTotal = computeSubscriptionTotal(modules, oldSelectedMods, 0, allowed, oldSeatAmount);
  const oldMonthlyPrice = oldTotal.discountedPrice + oldSeatAmount;

  const newTotal = computeSubscriptionTotal(modules, selectedModules as Record<string, boolean>, 0, allowed, newSeatAmount);
  const newMonthlyPrice = newTotal.discountedPrice + newSeatAmount;

  const delta = newMonthlyPrice - oldMonthlyPrice;

  if (delta <= 0) {
    return { midTerm: true, error: 'MIDTERM_DOWNGRADE' };
  }

  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const ratio = Math.min(1, remainingMs / thirtyDaysMs);
  let amount = Math.floor((ratio * delta) / 10) * 10;
  amount = Math.max(100, amount);

  return { midTerm: true, amount, endDate: new Date(endDateMs), proratedFromMonthly: newMonthlyPrice };
}

export function resolvePendingEndDate(pendingData: Record<string, any> | null | undefined, now: number): Date | null {
  if (!pendingData || pendingData.mid_term !== true || !pendingData.mid_term_end_date) {
    return null;
  }
  const d = new Date(pendingData.mid_term_end_date);
  if (isNaN(d.getTime()) || d.getTime() <= now) {
    return null;
  }
  return d;
}
