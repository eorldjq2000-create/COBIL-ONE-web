import { Firestore, Transaction } from 'firebase-admin/firestore';
import { computeRenewalEndDate } from './renewalEndDate';
import { toPurchasedModules } from './purchasedModules';
import { nextChargeOn } from './renewalPlan';
import { creditsAfterCardPayment } from './midTermProration';

export interface ApplyRenewalPaymentParams {
  db: Firestore;
  tx: Transaction;
  paymentId: string;
  pendingData: Record<string, unknown>;
  now: Date;
  actualPayment?: unknown;
  provider?: string;
  nextPaymentId?: string;
}

export async function applyRenewalPayment({
  db, tx, paymentId, pendingData, now,
  actualPayment, provider = 'portone_v2', nextPaymentId,
}: ApplyRenewalPaymentParams): Promise<{ success: boolean; code?: string; message?: string }> {
  const company_code = String(pendingData.company_code || '').trim();
  const uid = String(pendingData.uid || '');
  const companyRef = db.collection('Companies').doc(company_code);
  const userRef = db.collection('Users').doc(uid);
  const paymentRef = db.collection('payments').doc(paymentId);
  const processedRef = companyRef.collection('processedPayments').doc(paymentId);
  const isFullRenewal = pendingData.charge_kind === 'RENEWAL';

  // 모든 읽기를 쓰기 전으로
  const processedDoc = await tx.get(processedRef);
  if (processedDoc.exists) throw new Error('Already processed');

  const companyDoc = await tx.get(companyRef);
  if (!companyDoc.exists) {
    return { success: false, code: 'COMPANY_NOT_FOUND', message: '회사 정보를 찾을 수 없습니다.' };
  }
  const companyData = companyDoc.data() || {};

  let pendingRef: any = null;
  let priceNoticeRef: any = null;
  let priceNoticeDoc: any = null;

  if (isFullRenewal) {
    pendingRef = db.collection('PendingPayments').doc(paymentId);
    await tx.get(pendingRef);
    const targetNotice = pendingData.price_notice_target;
    if (targetNotice && typeof targetNotice === 'string') {
      priceNoticeRef = companyRef.collection('PriceNotices').doc(targetNotice);
      priceNoticeDoc = await tx.get(priceNoticeRef);
    }
  }

  const currentEnd = companyData.subscription_end_date ? (companyData.subscription_end_date.toDate?.() || new Date(companyData.subscription_end_date)) : null;
  const newEndDate = computeRenewalEndDate(currentEnd, now, 1);

  // 갱신은 activeModules·moduleSeats 보존 — 기간만 연장
  const companyUpdates: Record<string, unknown> = {
    subscriptionStatus: 'ACTIVE', subscription_end_date: newEndDate,
    billingCycle: 'MONTHLY', auto_renew: true, updated_at: now,
  };
  if (nextPaymentId) companyUpdates.next_payment_id = nextPaymentId;

  if (isFullRenewal) {
    const leadDays = Number(pendingData.next_charge_lead_days ?? 1);
    companyUpdates['billing.next_charge_on'] = nextChargeOn(newEndDate, leadDays);
    companyUpdates['billing.status'] = 'ACTIVE';
    companyUpdates['billing.attempt'] = 0;
    companyUpdates['billing.inflight_payment_id'] = null;
    companyUpdates['billing.auto_pay'] = true;
    if (pendingData.monthly_amount !== undefined) {
      companyUpdates['billing.locked_amount'] = Number(pendingData.monthly_amount);
    }
    const credits = creditsAfterCardPayment(companyData, pendingData);
    if (credits !== undefined) {
      companyUpdates.serviceCredits = credits;
    }
  }

  tx.update(companyRef, companyUpdates);

  tx.update(userRef, {
    subscriptionStatus: 'ACTIVE', subscription_status: 'active',
    subscription_end_date: newEndDate, billingCycle: 'MONTHLY',
    auto_renew: true, updated_at: now,
  });

  tx.set(processedRef, { paymentId, processedAt: now, amount: pendingData.amount });
  
  const selMods = (pendingData.selectedModules || {}) as Record<string, boolean>;

  tx.set(paymentRef, {
    payment_id: paymentId, order_id: paymentId, user_id: uid, uid, company_code,
    amount: pendingData.amount, plan_type: pendingData.planType || 'CUSTOM_MODULES',
    billing_cycle: 'MONTHLY', status: 'success', provider,
    is_renewal: true, portone_data: actualPayment || null, created_at: now,
    charge_kind: 'RENEWAL',
    period_start: currentEnd || now,
    previous_end_date: currentEnd,
    new_end_date: newEndDate,
    buyer_type: pendingData.buyer_type || 'CONSUMER',
    purchased_modules: toPurchasedModules(selMods),
    credits_applied: pendingData.credits_applied ?? 0,
  });

  if (isFullRenewal) {
    tx.update(pendingRef, { status: 'SUCCESS', updated_at: now });
    if (priceNoticeRef && priceNoticeDoc?.exists) {
      tx.update(priceNoticeRef, { status: 'APPLIED', applied_at: now });
    }
  }
  
  return { success: true };
}
