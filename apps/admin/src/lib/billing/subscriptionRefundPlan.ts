import { FieldValue } from 'firebase-admin/firestore';
import { planModuleRevocation } from './refundModules';

export interface RefundPlanContext {
  companyData: any;
  userData: any;
  paymentData: any;
  serverTimestamp: any;
}

export interface RefundPlanUpdates {
  companyUpdates: Record<string, any>;
  userUpdates: Record<string, any>;
}

export function computeSubscriptionRefundUpdates(ctx: RefundPlanContext): RefundPlanUpdates {
  const { companyData, userData, paymentData, serverTimestamp } = ctx;
  const chargeKind = paymentData.charge_kind || 'INITIAL';

  const companyUpdates: Record<string, any> = {};
  const userUpdates: Record<string, any> = {};

  // 공통 환불 처리
  companyUpdates['billing.auto_pay'] = false;
  companyUpdates['billing.status'] = 'ENDED';
  companyUpdates['billing.end_reason'] = 'REFUNDED';
  companyUpdates['billing.next_charge_on'] = FieldValue.delete();
  companyUpdates['billing.auto_renew'] = false;
  companyUpdates['subscription_revision'] = FieldValue.increment(1);
  companyUpdates['invite_quota_rev'] = FieldValue.increment(1);

  if (typeof paymentData.credits_applied === 'number' && paymentData.credits_applied > 0) {
    companyUpdates['serviceCredits'] = FieldValue.increment(paymentData.credits_applied);
  }

  // 1. INITIAL
  if (chargeKind === 'INITIAL') {
    const modulesToRevoke = Array.isArray(paymentData.purchased_modules)
      ? paymentData.purchased_modules
      : [];
    
    if (modulesToRevoke.length > 0) {
      const plan = planModuleRevocation(companyData.activeModules, modulesToRevoke);
      plan.revokedModules.forEach(mod => {
        companyUpdates[`activeModules.${mod}.status`] = 'REFUNDED';
        companyUpdates[`activeModules.${mod}.refunded_at`] = serverTimestamp;
        companyUpdates[`activeModules.${mod}.refund_payment_id`] = paymentData.id;
        
        if (userData?.activeModules?.[mod]) {
          userUpdates[`activeModules.${mod}.status`] = 'REFUNDED';
          userUpdates[`activeModules.${mod}.refunded_at`] = serverTimestamp;
        }
      });
      if (plan.expireSubscription) {
        companyUpdates['subscriptionStatus'] = 'EXPIRED';
        userUpdates['subscriptionStatus'] = 'EXPIRED';
      }
    }
  } 
  // 2. MID_TERM
  else if (chargeKind === 'MID_TERM') {
    if (Array.isArray(paymentData.added_modules)) {
      paymentData.added_modules.forEach((mod: string) => {
        companyUpdates[`activeModules.${mod}.status`] = 'REFUNDED';
        companyUpdates[`activeModules.${mod}.refunded_at`] = serverTimestamp;
        companyUpdates[`activeModules.${mod}.refund_payment_id`] = paymentData.id;

        if (userData?.activeModules?.[mod]) {
          userUpdates[`activeModules.${mod}.status`] = 'REFUNDED';
          userUpdates[`activeModules.${mod}.refunded_at`] = serverTimestamp;
        }
      });
    }

    if (paymentData.seat_changes && typeof paymentData.seat_changes === 'object') {
      for (const [mod, change] of Object.entries<any>(paymentData.seat_changes)) {
        if (change && typeof change.from === 'number') {
          companyUpdates[`activeModules.${mod}.paid_seats`] = change.from;
        }
      }
    }
  } 
  // 3. RENEWAL / SAME_CONFIG
  else if (chargeKind === 'RENEWAL' || chargeKind === 'SAME_CONFIG') {
    const prevEndStr = paymentData.previous_end_date;
    const newEndStr = paymentData.new_end_date;
    const currentEndStr = companyData.subscription_end_date;

    if (prevEndStr && newEndStr && currentEndStr) {
      const prevEnd = new Date(prevEndStr).getTime();
      const newEnd = new Date(newEndStr).getTime();
      const currentEnd = new Date(currentEndStr).getTime();

      const durationMs = newEnd - prevEnd;
      const revertedEndMs = currentEnd - durationMs;
      const revertedEndStr = new Date(revertedEndMs).toISOString().split('T')[0] + 'T23:59:59.999Z';

      companyUpdates['subscription_end_date'] = revertedEndStr;
      userUpdates['subscription_end_date'] = revertedEndStr;

      if (revertedEndMs < new Date(serverTimestamp.toDate ? serverTimestamp.toDate() : serverTimestamp).getTime()) {
        companyUpdates['subscriptionStatus'] = 'EXPIRED';
        userUpdates['subscriptionStatus'] = 'EXPIRED';
      }
    }
  }

  return { companyUpdates, userUpdates };
}
