import { FieldValue } from 'firebase-admin/firestore';

export function buildRedemptionDocId(couponCode: string, company_code: string, paymentId: string): string {
  return `${couponCode.toUpperCase().trim()}_${company_code.trim()}_${paymentId.trim()}`;
}

export interface CouponRestoreParams {
  paymentData: Record<string, any>;
  pendingData?: Record<string, any> | null;
  companyCode?: string | null;
  authoritativePaymentId: string;
}

export async function restoreCouponRedemptionInTx(
  tx: any,
  db: any,
  params: {
    couponCode: string;
    company_code: string;
    paymentId: string;
    now?: Date;
  }
): Promise<boolean> {
  const { couponCode, company_code, paymentId, now = new Date() } = params;
  const code = couponCode.trim().toUpperCase();
  const redemptionId = buildRedemptionDocId(code, company_code, paymentId);
  const redemptionRef = db.collection('CouponRedemptions').doc(redemptionId);
  const couponRef = db.collection('Coupons').doc(code);

  const [rSnap, cSnap] = await Promise.all([tx.get(redemptionRef), tx.get(couponRef)]);

  if (rSnap?.exists && rSnap.data()?.status === 'ACTIVE') {
    tx.update(redemptionRef, { status: 'REFUNDED', refunded_at: now });
    if (cSnap?.exists) {
      const cData = cSnap.data() || {};
      const currentCount = Number(cData.redemption_count || 0);
      const companyMap = (cData.company_redemptions || {}) as Record<string, number>;
      const currentComp = Number(companyMap[company_code] || 0);

      const updatedCompanyMap = { ...companyMap, [company_code]: Math.max(0, currentComp - 1) };
      tx.update(couponRef, {
        redemption_count: Math.max(0, currentCount - 1),
        company_redemptions: updatedCompanyMap,
        [`company_redemptions.${company_code}`]: Math.max(0, currentComp - 1),
        updated_at: now,
      });
    }
    return true;
  }

  return false;
}

export async function handleRefundCouponRestore(
  db: any,
  params: CouponRestoreParams
): Promise<{ status?: 'SUCCESS' | 'SKIPPED' | 'FAILED' }> {
  const { paymentData, pendingData, companyCode, authoritativePaymentId } = params;
  const couponCode = paymentData.coupon_code || paymentData.couponCode || pendingData?.coupon_code || pendingData?.couponCode;
  const finalCompanyCode = companyCode || paymentData.company_code;

  if (!couponCode || !finalCompanyCode) {
    return {};
  }

  try {
    let restored = false;
    if (typeof db.runTransaction === 'function') {
      restored = await db.runTransaction(async (tx: any) => {
        return restoreCouponRedemptionInTx(tx, db, {
          couponCode,
          company_code: finalCompanyCode,
          paymentId: authoritativePaymentId,
        });
      });
    }
    return { status: restored ? 'SUCCESS' : 'SKIPPED' };
  } catch (err: any) {
    console.error(`[refund] Coupon restore failed for payment ${authoritativePaymentId}:`, err);
    try {
      await db.collection('System_DLQ').doc(`coupon_restore_${authoritativePaymentId}`).set({
        type: 'COUPON_RESTORE_FAILURE',
        payment_id: authoritativePaymentId,
        company_code: finalCompanyCode,
        coupon_code: couponCode,
        error: err?.message || String(err),
        failed_at: FieldValue.serverTimestamp(),
      });
    } catch (dlqErr) {
      console.error('[refund] Failed to write to System_DLQ:', dlqErr);
    }
    return { status: 'FAILED' };
  }
}
