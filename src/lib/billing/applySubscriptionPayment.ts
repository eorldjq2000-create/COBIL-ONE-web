import { Firestore, Transaction } from 'firebase-admin/firestore';
import { MODULE_IDS, getSeatIncludedKey, tallySeats } from './seatPolicy';
import { loadSeatState } from './seatPolicy.server';
import { buildActiveModules } from './activateModules';
import { reconcileActiveModules } from './applySubscriptionPaymentModules';
import { toPurchasedModules } from './purchasedModules';
import { unionPayerModuleAccess } from './seatPurchase';
import { midTermGuard, creditsAfterCardPayment } from './midTermProration';
import { extractPaymentRecordFields } from './paymentRecordFields';
import { readCouponInTx, writeCouponRedemptionInTx } from './coupons/couponRedemptionTx';

export interface ApplySubscriptionPaymentParams {
  db: Firestore;
  tx: Transaction;
  paymentId: string;
  pendingData: Record<string, unknown>;
  now?: Date;
  endDate: Date;
  isRenewal?: boolean;
  actualPayment?: unknown;
  provider?: string;
  nextPaymentId?: string;
}

export interface ApplySubscriptionPaymentResult {
  success: boolean;
  code?: string;
  message?: string;
  module?: string;
  capacity?: number;
  required?: number;
}

export async function applySubscriptionPayment({
  db, tx, paymentId, pendingData, now = new Date(), endDate,
  isRenewal = false, actualPayment, provider = 'portone_v2', nextPaymentId,
}: ApplySubscriptionPaymentParams): Promise<ApplySubscriptionPaymentResult> {
  const company_code = String(pendingData.company_code || '').trim();
  const uid = String(pendingData.uid || '');
  const companyRef = db.collection('Companies').doc(company_code);
  const userRef = db.collection('Users').doc(uid);
  const paymentRef = db.collection('payments').doc(paymentId);
  const processedRef = companyRef.collection('processedPayments').doc(paymentId);
  const pendingRef = isRenewal ? null : db.collection('PendingPayments').doc(paymentId);
  const idemDocId = pendingData.idempotency_doc_id ? String(pendingData.idempotency_doc_id) : null;
  const idemRef = idemDocId ? db.collection('IdempotencyKeys').doc(idemDocId) : null;

  // 모든 읽기를 쓰기 전으로 (REVIEW #0, #1, strictTx)
  const processedDoc = await tx.get(processedRef);
  if (processedDoc.exists) throw new Error('Already processed');

  if (isRenewal) {
    const { applyRenewalPayment } = await import('./applyRenewalPayment');
    return applyRenewalPayment({ db, tx, paymentId, pendingData, now, actualPayment, provider, nextPaymentId });
  }

  const pDoc = pendingRef ? await tx.get(pendingRef) : null;
  if (pDoc?.data()?.status === 'SUCCESS') throw new Error('Already processed');
  if (pendingRef && pDoc?.data()?.status === 'SUPERSEDED') {
    tx.update(pendingRef, { status: 'SUPERSEDED_REFUND_REQUIRED', error: 'PAYMENT_SUPERSEDED', updated_at: now });
    return { success: false, code: 'PAYMENT_SUPERSEDED', message: '새 결제가 시작되어 이 결제는 개통할 수 없습니다.' };
  }
  if (pDoc?.data()?.status && String(pDoc.data()?.status).endsWith('_REFUND_REQUIRED')) {
    return { success: false, code: pDoc.data()?.error || pDoc.data()?.status, message: '환불 대상 결제입니다.' };
  }

  const livePending = pDoc?.exists ? pendingRef : null;
  const userDoc = await tx.get(userRef);
  const userData = (userDoc.exists ? userDoc.data() || {} : {}) as Record<string, unknown>;

  const seatState = await loadSeatState(tx, company_code, now.getTime());
  const companyDoc = seatState.companyDoc;
  if (!companyDoc?.exists || companyDoc.id !== company_code) {
    if (livePending) tx.update(livePending, { status: 'COMPANY_NOT_FOUND_REFUND_REQUIRED', error: 'COMPANY_NOT_FOUND', updated_at: now });
    return { success: false, code: 'COMPANY_NOT_FOUND_REFUND_REQUIRED', message: '회사 정보를 찾을 수 없어 결제를 개통할 수 없습니다 (환불 대상).' };
  }
  const companyData = (seatState.companyData || companyDoc.data() || {}) as Record<string, unknown>;

  // Revision 및 쿠폰 트랜잭션 읽기 (쓰기 전 완료)
  const currentSubRev = Number(companyData.subscription_revision ?? 0);
  if (pendingData.subscription_revision !== undefined && pendingData.subscription_revision !== currentSubRev) {
    if (livePending) tx.update(livePending, { status: 'REVISION_MISMATCH_REFUND_REQUIRED', error: 'SUBSCRIPTION_REVISION_MISMATCH', updated_at: now });
    return { success: false, code: 'SUBSCRIPTION_REVISION_MISMATCH', message: '구독 상태가 변경되어 개통할 수 없습니다.' };
  }
  const couponRead = await readCouponInTx(tx, db, pendingData, company_code, paymentId);
  if (!couponRead.valid) {
    if (livePending) tx.update(livePending, { status: 'COUPON_INVALID_REFUND_REQUIRED', error: couponRead.code || 'COUPON_INVALID', updated_at: now });
    return { success: false, code: couponRead.code, message: couponRead.message };
  }

  const guard = midTermGuard(pendingData, now.getTime());
  if (guard.kind === 'expired') {
    if (livePending) tx.update(livePending, { status: 'MIDTERM_EXPIRED_REFUND_REQUIRED', error: 'MIDTERM_EXPIRED', updated_at: now });
    return { success: false, code: 'MIDTERM_EXPIRED_REFUND_REQUIRED', message: '기간 중 변경 결제가 만료일 이후 처리되어 개통할 수 없습니다 (환불 대상).' };
  }
  if (guard.kind === 'keep') endDate = guard.endDate;

  const currentInviteRev = Number(companyData.invite_quota_rev ?? 0);
  const selMods = (pendingData.selectedModules || {}) as Record<string, boolean>;
  const candMods = MODULE_IDS.filter((m) => Boolean(selMods[m]));
  const extraSeatsMap = (pendingData.extra_seats || {}) as Record<string, number>;
  const pricingCfg = seatState.pricing;
  const candCompany = { ...companyData, subscriptionStatus: 'ACTIVE', activeModules: buildActiveModules(selMods, now.toISOString()) };
  const effectiveUsers = unionPayerModuleAccess(seatState.users, uid, candMods);
  const tally = tallySeats(effectiveUsers, seatState.invites, candMods, candCompany, now.getTime());

  for (const m of candMods) {
    const inc = Number(pricingCfg[getSeatIncludedKey(m)] ?? 5);
    const extra = Number(extraSeatsMap[m] || 0);
    const capacity = inc + extra, used = tally[m]?.used ?? 0;
    if (capacity < used) {
      if (livePending) tx.update(livePending, { status: 'SEAT_BELOW_ASSIGNED_REFUND_REQUIRED', error: 'SEAT_BELOW_ASSIGNED', failed_module: m, capacity, required: used, updated_at: now });
      return { success: false, code: 'SEAT_BELOW_ASSIGNED', module: m, capacity, required: used, message: `모듈(${m}) 새 정원 부족` };
    }
  }

  const newPlanType = 'CUSTOM_MODULES';
  const companyUpdates: Record<string, unknown> = {
    planType: newPlanType, subscriptionStatus: 'ACTIVE', subscription_end_date: endDate,
    billingCycle: 'MONTHLY', auto_renew: true,
    activeModules: reconcileActiveModules({
      existingActiveModules: companyData.activeModules as Record<string, any>,
      newActiveModules: buildActiveModules(selMods, now.toISOString(), pendingData.addon_quantities as Record<string, number> | undefined),
      selectedModules: selMods,
      isMidTerm: guard.kind === 'keep' || pendingData.is_mid_term === true || pendingData.mid_term === true,
    }),
    subscription_revision: currentSubRev + 1, invite_quota_rev: currentInviteRev + 1,
    pending_payment_id: null, updated_at: now,
  };
  const credits = creditsAfterCardPayment(companyData, pendingData);
  if (credits !== undefined) companyUpdates.serviceCredits = credits;

  const seatPrices = (pendingData.seat_unit_prices || {}) as Record<string, number>;
  const pricingVer = String(pendingData.pricing_version || 'v0');
  for (const m of MODULE_IDS) {
    companyUpdates[`moduleSeats.${m}.extra`] = selMods[m] ? extraSeatsMap[m] || 0 : 0;
    if (selMods[m]) {
      companyUpdates[`moduleSeats.${m}.extraUnitPrice`] = seatPrices[m] || 0;
      companyUpdates[`moduleSeats.${m}.pricingVersion`] = pricingVer;
    }
  }

  if (!companyData.seat_assignment_started_at && seatState.users.length > 0) {
    const nonMasters = seatState.users.filter((u) => u.status !== 'WITHDRAWN' && !u.is_withdrawn && u.role !== 'master');
    if (nonMasters.length === 0) companyUpdates.seat_assignment_started_at = now.toISOString();
  }
  if (livePending) tx.update(livePending, { status: 'SUCCESS', verifiedAt: now });
  tx.update(companyRef, companyUpdates);

  const userUpdates: Record<string, unknown> = {
    planType: newPlanType, subscriptionStatus: 'ACTIVE', subscription_status: 'active',
    subscription_end_date: endDate, billingCycle: 'MONTHLY', auto_renew: true, updated_at: now,
  };
  if (Array.isArray(userData.moduleAccess)) {
    userUpdates.moduleAccess = Array.from(new Set([...(userData.moduleAccess as string[]), ...candMods]));
  }
  tx.update(userRef, userUpdates);

  if (idemRef) tx.set(idemRef, { status: 'SUCCESS', verifiedAt: now }, { merge: true });
  tx.set(processedRef, { paymentId, processedAt: now, amount: pendingData.amount });

  writeCouponRedemptionInTx(tx, couponRead, { company_code, paymentId, uid, pendingData, now });

  const recordFields = extractPaymentRecordFields({
    isRenewal: false, isMidTerm: guard.kind === 'keep', companyData,
    selectedModules: selMods, extraSeats: extraSeatsMap, now, newEndDate: endDate,
  });

  const finalPaymentData: Record<string, unknown> = {
    payment_id: paymentId, paymentId, order_id: paymentId, user_id: uid, uid, company_code,
    amount: pendingData.amount, plan_type: newPlanType, purchased_modules: toPurchasedModules(selMods),
    billing_cycle: 'MONTHLY', status: 'success', provider, portone_data: actualPayment || null,
    created_at: now, buyer_type: pendingData.buyer_type || 'CONSUMER', paid_at: now, ...recordFields,
  };
  if (credits !== undefined) finalPaymentData.credits_applied = credits;
  if (couponRead.hasCoupon) {
    finalPaymentData.coupon_code = couponRead.couponCode;
    finalPaymentData.discount_amount = Number(pendingData.discount_amount || 0);
  }

  tx.set(paymentRef, finalPaymentData);
  return { success: true };
}
