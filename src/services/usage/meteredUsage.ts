import { FieldValue } from 'firebase-admin/firestore';
import {
  type UsageFeature,
  usageMonthId,
  usageLogId,
  validateUnitKey,
  USAGE_FEATURE_REGISTRY,
} from '@/lib/usage/usageFeatures';
import { clampUsagePricing } from '@/lib/usage/usagePricingLimits';
import { planUsage, type UsageCtx, type UsageResult } from '@/lib/usage/planUsage';
import {
  usageMonthlyRef,
  buildMonthlyReserveUpdates,
  buildMonthlyRefundUpdates,
  buildUsageLogData,
  buildRefundLogData,
  restoreUsageCoins,
  type UsageReadState,
  type UsageRefundState,
} from './usageMonthly';
import { usagePricingRef } from './usagePricing';
import { readTokenState, writeConsume, readRestoreState } from '@/services/tokens/tokenLedger';

export type { UsageCtx, UsageResult, UsageReadState, UsageRefundState };

export async function readUsageState(t: any, db: any, ctx: UsageCtx): Promise<UsageReadState> {
  validateUnitKey(ctx.unitKey);
  const month = usageMonthId(ctx.now);
  const logId = usageLogId(ctx.feature, ctx.unitKey);
  const companyRef = db.collection('Companies').doc(ctx.cc);
  const logRef = companyRef.collection('System_Idempotency_Logs').doc(logId);
  const monthlyRef = usageMonthlyRef(db, ctx.cc, month);
  const pRef = usagePricingRef(db);
  const trialRef = companyRef.collection('Settings').doc('UsageTrials');

  const reads: Promise<any>[] = [t.get(logRef), t.get(monthlyRef), t.get(pRef)];
  if (ctx.feature === 'trade_doc') reads.push(t.get(trialRef));
  const [logSnap, monthSnap, pricingSnap, trialSnap] = await Promise.all(reads);

  if (logSnap.exists) {
    return {
      isReplay: true,
      existingLog: logSnap.data() || {},
      ctx, month, logId, logRef, monthlyRef, trialRef, monthlyData: {},
      plan: { mode: 'COUNT_ONLY', units: 1, includedUnits: 0, chargedUnits: 0, coins: 0, includedAtMonth: null },
    };
  }

  const pricing = clampUsagePricing(pricingSnap.exists ? pricingSnap.data() : null);
  const monthlyData = monthSnap.exists ? (monthSnap.data()?.[ctx.feature] || {}) : {};
  const trialDocUsed = trialSnap?.exists ? (trialSnap.data()?.trade_doc_used || 0) : 0;
  const plan = planUsage({ feature: ctx.feature, pricing, monthlyData, ctx: { ...ctx, trialDocUsed } });

  let tokenState: any;
  if (plan.mode === 'COIN') {
    tokenState = await readTokenState(t, db, ctx.cc);
  }

  return { isReplay: false, ctx, month, logId, logRef, monthlyRef, trialRef, monthlyData, plan, tokenState };
}

export function writeReserveUsage(t: any, db: any, state: UsageReadState, ctx: UsageCtx): UsageResult {
  if (state.isReplay) {
    const charge = state.existingLog?.charge || {};
    return {
      replay: true,
      mode: charge.mode || 'COUNT_ONLY',
      coins: charge.coins || 0,
      month: charge.month || state.month,
      ledgerId: charge.ledger_id || null,
    };
  }

  if (state.plan.mode === 'NEEDS_CONSENT') {
    return { replay: false, mode: 'NEEDS_CONSENT', coins: state.plan.coins, month: state.month, ledgerId: null };
  }

  let ledgerId: string | null = null;
  if (state.plan.mode === 'COIN') {
    const featureName = USAGE_FEATURE_REGISTRY[ctx.feature]?.nameKo || ctx.feature;
    const consumeRes = writeConsume(t, db, state.tokenState, {
      amount: state.plan.coins,
      type: 'USAGE',
      description: featureName,
      uid: ctx.uid,
      idempotency_key: state.logId,
      ref: { type: 'usage', id: state.logId },
      status: ctx.ledgerStatus || 'COMPLETED',
    });
    ledgerId = consumeRes.ledgerId;
  }

  if (state.plan.mode === 'TRIAL' && ctx.feature === 'trade_doc') {
    t.set(state.trialRef, { trade_doc_used: FieldValue.increment(state.plan.units) }, { merge: true });
  }

  const monthUpdates = buildMonthlyReserveUpdates(ctx.feature, state.plan, state.monthlyData?.included_at_month);
  t.set(state.monthlyRef, monthUpdates, { merge: true });
  t.set(state.logRef, buildUsageLogData(ctx, state, ledgerId));

  return { replay: false, mode: state.plan.mode, coins: state.plan.coins, month: state.month, ledgerId };
}

export async function readRefundState(
  t: any,
  db: any,
  target: { cc: string; feature: UsageFeature; unitKey: string }
): Promise<UsageRefundState> {
  const { cc, feature, unitKey } = target;
  validateUnitKey(unitKey);
  const logId = usageLogId(feature, unitKey);
  const logRef = db.collection('Companies').doc(cc).collection('System_Idempotency_Logs').doc(logId);
  const logSnap = await t.get(logRef);

  if (!logSnap.exists) {
    return { exists: false, alreadyRefunded: false, cc, feature, unitKey, logRef, charge: {}, monthDocRef: null };
  }
  const logData = logSnap.data() || {};
  const charge = logData.charge || {};
  if (charge.refunded === true) {
    return { exists: true, alreadyRefunded: true, cc, feature, unitKey, logRef, charge, monthDocRef: null };
  }

  const targetMonth = charge.month || usageMonthId();
  const monthDocRef = usageMonthlyRef(db, cc, targetMonth);
  const reads: Promise<any>[] = [t.get(monthDocRef)];
  if (charge.mode === 'COIN' && charge.ledger_id && charge.coins > 0) {
    reads.push(readRestoreState(t, db, cc, charge.ledger_id));
  }
  const [, restoreState] = await Promise.all(reads);

  return { exists: true, alreadyRefunded: false, cc, feature, unitKey, logRef, charge, monthDocRef, restoreState };
}

export function writeRefundUsage(
  t: any,
  db: any,
  rstate: UsageRefundState,
  opts?: { uid?: string; description?: string; releaseUnits?: number }
): { refunded: boolean; coins: number } {
  if (!rstate.exists || rstate.alreadyRefunded || rstate.charge.refunded === true) {
    return { refunded: false, coins: 0 };
  }

  const totalUnits = rstate.charge.units || 1;
  const releaseUnits = opts?.releaseUnits !== undefined ? Math.min(opts.releaseUnits, totalUnits) : totalUnits;
  if (releaseUnits <= 0) return { refunded: false, coins: 0 };

  const chargedUnits = rstate.charge.charged_units || 0;
  const releaseCharged = Math.min(releaseUnits, chargedUnits);
  const releaseIncluded = releaseUnits - releaseCharged;
  const coinsPerUnit = rstate.charge.coins_per_unit || (chargedUnits > 0 ? Math.round(rstate.charge.coins / chargedUnits) : 0);
  const coinsToRefund = releaseUnits >= totalUnits ? (rstate.charge.coins || 0) : releaseCharged * coinsPerUnit;

  restoreUsageCoins(t, db, rstate.restoreState, coinsToRefund, opts?.description, opts?.uid);
  t.set(rstate.monthDocRef, buildMonthlyRefundUpdates(rstate.feature, releaseUnits, releaseIncluded, releaseCharged, coinsToRefund), { merge: true });
  t.set(rstate.logRef, buildRefundLogData(rstate.charge, releaseUnits, releaseIncluded, releaseCharged, coinsToRefund), { merge: true });

  return { refunded: true, coins: coinsToRefund };
}

export async function reserveUsage(db: any, ctx: UsageCtx): Promise<UsageResult> {
  return db.runTransaction(async (t: any) => {
    const state = await readUsageState(t, db, ctx);
    return writeReserveUsage(t, db, state, ctx);
  });
}

export async function refundUsage(
  db: any,
  target: { cc: string; feature: UsageFeature; unitKey: string },
  opts?: { uid?: string; description?: string; releaseUnits?: number }
): Promise<{ refunded: boolean; coins: number }> {
  return db.runTransaction(async (t: any) => {
    const rstate = await readRefundState(t, db, target);
    return writeRefundUsage(t, db, rstate, opts);
  });
}
