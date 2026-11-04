import { Firestore } from 'firebase-admin/firestore';
import { restoreCouponRedemptionInTx } from '@/lib/billing/coupons/couponRedemptionTx';

export async function restoreCouponRedemptionByPaymentId(
  db: Firestore,
  paymentId: string,
  now = new Date()
): Promise<boolean> {
  const paymentRef = db.collection('payments').doc(paymentId);
  const pSnap = await paymentRef.get();
  if (!pSnap.exists) return false;

  const pData = pSnap.data() || {};
  const couponCode = pData.coupon_code || pData.couponCode;
  const company_code = pData.company_code;

  if (!couponCode || !company_code) return false;

  return db.runTransaction(async (tx) => {
    return restoreCouponRedemptionInTx(tx, db, {
      couponCode,
      company_code,
      paymentId,
      now,
    });
  });
}

export async function listCouponRedemptionsByCompany(
  db: Firestore,
  company_code: string,
  limitCount = 50
) {
  const snap = await db
    .collection('CouponRedemptions')
    .where('company_code', '==', company_code)
    .orderBy('redeemed_at', 'desc')
    .limit(limitCount)
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function listCouponRedemptionsByCoupon(
  db: Firestore,
  couponCode: string,
  limitCount = 100
) {
  const snap = await db
    .collection('CouponRedemptions')
    .where('coupon_code', '==', couponCode.toUpperCase().trim())
    .orderBy('redeemed_at', 'desc')
    .limit(limitCount)
    .get();

  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
