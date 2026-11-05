import { Firestore } from 'firebase-admin/firestore';
import { Coupon, DiscountCalculationResult } from './types';
import { calculateCouponDiscount } from './couponCalculator';

export interface PrepareCouponParams {
  adminDb: Firestore;
  couponCode?: string | null;
  company_code: string;
  baseAmount: number;
  selectedModules?: Record<string, boolean>;
  modulePrices?: Record<string, number>;
  activeModules?: Record<string, any>;
  now?: Date;
}

export interface PrepareCouponResult {
  valid: boolean;
  couponCode?: string;
  discountAmount: number;
  finalAmount: number;
  error?: string;
  message?: string;
  status?: number;
}

export async function prepareCouponDiscount(params: PrepareCouponParams): Promise<PrepareCouponResult> {
  const { adminDb, couponCode, company_code, baseAmount, selectedModules, modulePrices, activeModules, now = new Date() } = params;

  if (!couponCode || typeof couponCode !== 'string' || !couponCode.trim()) {
    return { valid: true, discountAmount: 0, finalAmount: baseAmount };
  }

  const cleanCode = couponCode.trim().toUpperCase();
  const couponRef = adminDb.collection('Coupons').doc(cleanCode);
  const couponSnap = await couponRef.get();

  if (!couponSnap.exists) {
    return { valid: false, error: 'COUPON_NOT_FOUND', message: '존재하지 않는 쿠폰입니다.', status: 400, discountAmount: 0, finalAmount: baseAmount };
  }

  const coupon = couponSnap.data() as Coupon;

  const [companyRedemptionsSnap, priorPaymentsSnap] = await Promise.all([
    adminDb
      .collection('CouponRedemptions')
      .where('coupon_code', '==', cleanCode)
      .where('company_code', '==', company_code)
      .where('status', '==', 'ACTIVE')
      .get(),
    adminDb
      .collection('payments')
      .where('company_code', '==', company_code)
      .where('status', '==', 'success')
      .limit(1)
      .get(),
  ]);

  const companyRedemptionCount = companyRedemptionsSnap.docs.length;
  const isFirstPayment = priorPaymentsSnap.empty;

  const calc: DiscountCalculationResult = calculateCouponDiscount({
    coupon,
    baseAmount,
    selectedModules,
    modulePrices,
    activeModules,
    companyRedemptionCount,
    isFirstPayment,
    now,
  });

  if (!calc.valid) {
    return {
      valid: false,
      couponCode: cleanCode,
      error: calc.errorCode || 'COUPON_INVALID',
      message: calc.errorMessage || '사용할 수 없는 쿠폰입니다.',
      status: 400,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  return {
    valid: true,
    couponCode: cleanCode,
    discountAmount: calc.discountAmount,
    finalAmount: calc.finalAmount,
  };
}
