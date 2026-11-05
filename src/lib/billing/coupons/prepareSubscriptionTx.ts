import { Firestore, FieldValue } from 'firebase-admin/firestore';

export type TxOutcome =
  | { type: 'REUSED' }
  | { type: 'CHANGED' }
  | { type: 'SUCCESS'; response: unknown }
  | { type: 'OK'; paymentId: string; amount: number; mid_term?: boolean; mid_term_end_date?: string };

export interface RunPrepareSubscriptionTxParams {
  adminDb: Firestore;
  company_code: string;
  uid: string;
  paymentId: string;
  finalAmount: number;
  rawSubTotal: number;
  appliedCredits: number;
  selectedModules: Record<string, boolean>;
  seatValidation: any;
  buyer: any;
  midTerm: boolean;
  midTermEndDate?: string;
  proratedFromMonthly?: number;
  couponRes: { couponCode?: string; discountAmount: number };
  companyData: Record<string, unknown>;
  idempotencyKey?: string | null;
  idemDocId?: string;
  bodyHash?: string;
  expiresAt: Date;
  addon_quantities?: Record<string, number>;
}

export async function runPrepareSubscriptionTx(params: RunPrepareSubscriptionTxParams): Promise<TxOutcome> {
  const {
    adminDb, company_code, uid, paymentId, finalAmount, rawSubTotal, appliedCredits,
    selectedModules, seatValidation, buyer, midTerm, midTermEndDate, proratedFromMonthly,
    couponRes, companyData, idempotencyKey, idemDocId, bodyHash, expiresAt, addon_quantities,
  } = params;

  return adminDb.runTransaction(async (tx): Promise<TxOutcome> => {
    const idemRef = (idempotencyKey && idemDocId) ? adminDb.collection('IdempotencyKeys').doc(idemDocId) : null;
    const idemSnap = idemRef ? await tx.get(idemRef) : null;
    if (idemSnap?.exists) {
      const d = idemSnap.data() || {};
      if (d.body_hash !== bodyHash) return { type: 'REUSED' };
      if (d.status === 'SUCCESS') return { type: 'SUCCESS', response: d.response || { success: true, paymentId: d.payment_id, amount: d.amount } };
      if (d.status === 'PENDING' && d.payment_id) {
        const pSnap = await tx.get(adminDb.collection('PendingPayments').doc(d.payment_id));
        const p = pSnap.data() || {};
        const exp = p.expires_at ? new Date(p.expires_at.toDate?.() || p.expires_at).getTime() : 0;
        if (pSnap.exists && p.status === 'PENDING' && exp > Date.now()) {
          return { type: 'OK', paymentId: d.payment_id, amount: d.amount, mid_term: p.mid_term, mid_term_end_date: p.mid_term_end_date };
        }
      }
    }

    const cSnap = await tx.get(adminDb.collection('Companies').doc(company_code));
    const cData = cSnap.data() || {};
    if (Number(cData.subscription_revision ?? 0) !== Number(companyData.subscription_revision ?? 0)) return { type: 'CHANGED' };

    const prevPendingId = cData.pending_payment_id;
    const prevPendingRef = prevPendingId ? adminDb.collection('PendingPayments').doc(prevPendingId) : null;
    const prevSnap = prevPendingRef ? await tx.get(prevPendingRef) : null;

    const pendingRef = adminDb.collection('PendingPayments').doc(paymentId);
    const pendingDataToSave: any = {
      type: 'subscription', paymentId, amount: finalAmount, expected_amount: finalAmount, amount_source: 'server',
      uid, company_code, selectedModules, extra_seats: seatValidation.extraSeats,
      addon_quantities: addon_quantities || null,
      seat_unit_prices: seatValidation.seatUnitPrices, seat_amount: seatValidation.seatAmount,
      pricing_version: seatValidation.pricingVersion, subscription_revision: Number(cData.subscription_revision ?? 0),
      invite_quota_rev: Number(cData.invite_quota_rev ?? 0), idempotency_doc_id: idemDocId || null,
      status: 'PENDING', credits_applied: appliedCredits, planType: 'CUSTOM_MODULES', expires_at: expiresAt,
      created_at: FieldValue.serverTimestamp(), buyer_type: buyer.type, ...(buyer.brn && { buyer_brn: buyer.brn }),
      ...(midTerm && { mid_term: true, mid_term_end_date: midTermEndDate, prorated_from_monthly: proratedFromMonthly }),
      ...(couponRes.couponCode && { coupon_code: couponRes.couponCode, discount_amount: couponRes.discountAmount, original_amount: rawSubTotal }),
    };
    tx.create(pendingRef, pendingDataToSave);
    if (prevPendingRef && prevSnap?.exists && prevSnap.data()?.status === 'PENDING') {
      tx.update(prevPendingRef, { status: 'SUPERSEDED', superseded_by: paymentId, updated_at: new Date() });
    }
    const companyUpdate: any = { pending_payment_id: paymentId, updated_at: new Date() };
    if (buyer.type === 'BUSINESS') {
      companyUpdate.buyer_profile = { type: 'BUSINESS', brn: buyer.brn, confirmed_at: FieldValue.serverTimestamp(), confirmed_by: uid };
    }
    tx.update(adminDb.collection('Companies').doc(company_code), companyUpdate);
    if (idemRef) {
      tx.set(idemRef, {
        idempotency_key: idempotencyKey, body_hash: bodyHash, payment_id: paymentId,
        amount: finalAmount, status: 'PENDING', company_code, uid,
        created_at: FieldValue.serverTimestamp(), expires_at: expiresAt,
      });
    }
    return { type: 'OK', paymentId, amount: finalAmount, mid_term: midTerm, mid_term_end_date: midTermEndDate };
  });
}
