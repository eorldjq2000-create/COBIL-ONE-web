import { Firestore, Transaction, FieldValue } from 'firebase-admin/firestore';

export interface CouponTxReadResult {
  hasCoupon: boolean;
  couponCode?: string;
  couponRef?: any;
  redemptionRef?: any;
  alreadyRedeemed: boolean;
  valid: boolean;
  code?: string;
  message?: string;
}

export function buildRedemptionDocId(couponCode: string, company_code: string, paymentId: string): string {
  return `${couponCode.toUpperCase().trim()}_${company_code.trim()}_${paymentId.trim()}`;
}

export async function readCouponInTx(
  tx: Transaction,
  db: Firestore,
  pendingData: Record<string, unknown>,
  company_code: string,
  paymentId: string
): Promise<CouponTxReadResult> {
  const rawCode = pendingData.coupon_code || pendingData.couponCode;
  if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
    return { hasCoupon: false, alreadyRedeemed: false, valid: true };
  }

  const couponCode = rawCode.trim().toUpperCase();
  const couponRef = db.collection('Coupons').doc(couponCode);
  const redemptionId = buildRedemptionDocId(couponCode, company_code, paymentId);
  const redemptionRef = db.collection('CouponRedemptions').doc(redemptionId);

  const [couponSnap, redemptionSnap] = await Promise.all([
    tx.get(couponRef),
    tx.get(redemptionRef),
  ]);

  if (redemptionSnap?.exists) {
    return {
      hasCoupon: true,
      couponCode,
      couponRef,
      redemptionRef,
      alreadyRedeemed: true,
      valid: true,
    };
  }

  if (!couponSnap?.exists) {
    return {
      hasCoupon: true,
      couponCode,
      couponRef,
      redemptionRef,
      alreadyRedeemed: false,
      valid: false,
      code: 'COUPON_NOT_FOUND',
      message: '쿠폰 정보를 찾을 수 없습니다.',
    };
  }

  const couponData = couponSnap.data() || {};
  if (!couponData.active) {
    return {
      hasCoupon: true,
      couponCode,
      couponRef,
      redemptionRef,
      alreadyRedeemed: false,
      valid: false,
      code: 'COUPON_INACTIVE',
      message: '비활성화된 쿠폰입니다.',
    };
  }

  const maxRedemptions = Number(couponData.max_redemptions || 0);
  const redemptionCount = Number(couponData.redemption_count || 0);
  if (maxRedemptions > 0 && redemptionCount >= maxRedemptions) {
    return {
      hasCoupon: true,
      couponCode,
      couponRef,
      redemptionRef,
      alreadyRedeemed: false,
      valid: false,
      code: 'COUPON_LIMIT_EXCEEDED',
      message: '쿠폰 발급 수량이 모두 소진되었습니다.',
    };
  }

  const perCompanyLimit = Number(couponData.per_company_limit || 0);
  const companyRedemptions = (couponData.company_redemptions || {}) as Record<string, number>;
  const companyRedemptionCount = Number(companyRedemptions[company_code] || 0);
  if (perCompanyLimit > 0 && companyRedemptionCount >= perCompanyLimit) {
    return {
      hasCoupon: true,
      couponCode,
      couponRef,
      redemptionRef,
      alreadyRedeemed: false,
      valid: false,
      code: 'COUPON_COMPANY_LIMIT_EXCEEDED',
      message: '기업당 쿠폰 사용 한도를 초과했습니다.',
    };
  }

  return {
    hasCoupon: true,
    couponCode,
    couponRef,
    redemptionRef,
    alreadyRedeemed: false,
    valid: true,
  };
}

export function writeCouponRedemptionInTx(
  tx: Transaction,
  couponRead: CouponTxReadResult,
  params: {
    company_code: string;
    paymentId: string;
    uid: string;
    pendingData: Record<string, unknown>;
    now: Date;
  }
) {
  if (!couponRead.hasCoupon || couponRead.alreadyRedeemed || !couponRead.valid) {
    return;
  }

  const { couponCode, couponRef, redemptionRef } = couponRead;
  const { company_code, paymentId, uid, pendingData, now } = params;

  const redemptionData = {
    code: couponCode!,
    coupon_code: couponCode!,
    company_code,
    payment_id: paymentId,
    user_id: uid,
    discount_amount: Number(pendingData.discount_amount || 0),
    original_amount: Number(pendingData.original_amount || 0),
    final_amount: Number(pendingData.amount || 0),
    status: 'ACTIVE',
    redeemed_at: now,
  };

  tx.create(redemptionRef, redemptionData);
  tx.update(couponRef, {
    redemption_count: FieldValue.increment(1),
    [`company_redemptions.${company_code}`]: FieldValue.increment(1),
    updated_at: now,
  });
}

export async function restoreCouponRedemptionInTx(
  tx: Transaction,
  db: Firestore,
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
    tx.update(redemptionRef, {
      status: 'REFUNDED',
      refunded_at: now,
    });
    if (cSnap?.exists) {
      const cData = cSnap.data() || {};
      const currentCount = Number(cData.redemption_count || 0);
      const companyMap = (cData.company_redemptions || {}) as Record<string, number>;
      const currentComp = Number(companyMap[company_code] || 0);

      const nextCount = Math.max(0, currentCount - 1);
      const nextComp = Math.max(0, currentComp - 1);

      tx.update(couponRef, {
        redemption_count: nextCount,
        [`company_redemptions.${company_code}`]: nextComp,
        updated_at: now,
      });
    }
    return true;
  }

  return false;
}
