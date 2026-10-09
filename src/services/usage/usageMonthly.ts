import { FieldValue } from 'firebase-admin/firestore';
import { kstEndOfDayAfter } from '@/lib/kst';
import { type UsageFeature, isAllowedExtra } from '@/lib/usage/usageFeatures';
import type { UsagePlan, UsageCtx } from '@/lib/usage/planUsage';
import { type RestoreState, writeRestore } from '@/services/tokens/tokenLedger';

export interface UsageReadState {
  isReplay: boolean;
  existingLog?: Record<string, any>;
  ctx: UsageCtx;
  month: string;
  logId: string;
  logRef: any;
  monthlyRef: any;
  trialRef: any;
  monthlyData: any;
  plan: UsagePlan;
  tokenState?: any;
}

export interface UsageRefundState {
  exists: boolean;
  alreadyRefunded: boolean;
  cc: string;
  feature: UsageFeature;
  unitKey: string;
  logRef: any;
  charge: Record<string, any>;
  monthDocRef: any;
  restoreState?: RestoreState;
}

export function usageMonthlyRef(db: any, cc: string, month: string): any {
  return db.collection('Companies').doc(cc).collection('UsageMonthly').doc(month);
}

export function buildMonthlyReserveUpdates(
  feature: UsageFeature,
  plan: UsagePlan,
  recordedIncludedAtMonth?: number | null
): Record<string, any> {
  const updates: Record<string, any> = {
    [`${feature}.count`]: FieldValue.increment(plan.units),
    [`${feature}.included_used`]: FieldValue.increment(plan.includedUnits),
    [`${feature}.charged_units`]: FieldValue.increment(plan.chargedUnits),
    [`${feature}.coins`]: FieldValue.increment(plan.coins),
  };
  if (plan.mode === 'TRIAL') {
    updates[`${feature}.trial_used`] = FieldValue.increment(plan.units);
  }
  if (typeof recordedIncludedAtMonth !== 'number' && plan.includedAtMonth !== null) {
    updates[`${feature}.included_at_month`] = plan.includedAtMonth;
  }
  return updates;
}

export function buildMonthlyRefundUpdates(
  feature: UsageFeature,
  releaseUnits: number,
  releaseIncluded: number,
  releaseCharged: number,
  coinsToRefund: number
): Record<string, any> {
  return {
    [`${feature}.refunded`]: FieldValue.increment(releaseUnits),
    [`${feature}.included_used`]: FieldValue.increment(-releaseIncluded),
    [`${feature}.charged_units`]: FieldValue.increment(-releaseCharged),
    [`${feature}.coins`]: FieldValue.increment(-coinsToRefund),
  };
}

export function buildUsageLogData(
  ctx: UsageCtx,
  state: UsageReadState,
  ledgerId: string | null
): Record<string, any> {
  const chargedUnits = state.plan.chargedUnits;
  const coinsPerUnit = chargedUnits > 0 ? Math.round(state.plan.coins / chargedUnits) : 0;
  return {
    schema: 'usage_v1',
    operation: 'usage',
    feature: ctx.feature,
    unit_key: ctx.unitKey,
    uid: ctx.uid,
    charge: {
      mode: state.plan.mode,
      units: state.plan.units,
      included_units: state.plan.includedUnits,
      charged_units: state.plan.chargedUnits,
      coins: state.plan.coins,
      coins_per_unit: coinsPerUnit,
      month: state.month,
      ledger_id: ledgerId,
      refunded: false,
    },
    created_at: FieldValue.serverTimestamp(),
    expires_at: kstEndOfDayAfter(ctx.now || new Date(), { days: 180 }),
  };
}

export function buildRefundLogData(
  charge: Record<string, any>,
  releaseUnits: number,
  releaseIncluded: number,
  releaseCharged: number,
  coinsToRefund: number
): Record<string, any> {
  const totalUnits = charge.units || 1;
  return {
    charge: {
      ...charge,
      units: totalUnits - releaseUnits,
      charged_units: (charge.charged_units || 0) - releaseCharged,
      included_units: (charge.included_units || 0) - releaseIncluded,
      coins: (charge.coins || 0) - coinsToRefund,
      refunded: releaseUnits >= totalUnits,
    },
    updated_at: FieldValue.serverTimestamp(),
  };
}

export function restoreUsageCoins(
  t: any,
  db: any,
  restoreState?: RestoreState,
  coinsToRefund?: number,
  description?: string,
  uid?: string | null
): void {
  if (!coinsToRefund || coinsToRefund <= 0 || !restoreState) return;
  const origAmount = Math.abs(restoreState.originalLedger?.amount || 0);
  let rs = restoreState;
  if (coinsToRefund !== origAmount && restoreState.originalLedger) {
    const origAllocations = restoreState.originalLedger.allocations || [];
    let remainingNeed = coinsToRefund;
    const slicedAllocations: any[] = [];
    for (const alloc of origAllocations) {
      if (remainingNeed <= 0) break;
      const take = Math.min(alloc.amount, remainingNeed);
      slicedAllocations.push({ ...alloc, amount: take });
      remainingNeed -= take;
    }
    rs = {
      ...restoreState,
      originalLedger: {
        ...restoreState.originalLedger,
        amount: -coinsToRefund,
        allocations: slicedAllocations,
      },
    };
  }
  writeRestore(t, db, rs, { amount: coinsToRefund, description: description || '사용량 환불', uid: uid ?? null, finalStatus: 'REFUNDED' });
}

export interface WriteUsageExtrasParams {
  cc: string;
  feature: UsageFeature;
  month: string;
}

export type UsageExtras = Record<string, number>;

export function writeUsageExtras(
  t: any,
  db: any,
  target: WriteUsageExtrasParams,
  extras: UsageExtras
): void {
  const { cc, feature, month } = target;
  const updates: Record<string, any> = {};

  for (const [key, val] of Object.entries(extras)) {
    if (val === undefined || val === null) continue;
    if (!isAllowedExtra(feature, key)) {
      const error = new Error(`USAGE_EXTRA_INVALID: ${key} is not allowed for feature ${feature}`);
      (error as any).code = 'USAGE_EXTRA_INVALID';
      throw error;
    }
    updates[`${feature}.${key}`] = FieldValue.increment(val);
  }

  if (Object.keys(updates).length > 0) {
    t.set(usageMonthlyRef(db, cc, month), updates, { merge: true });
  }
}
