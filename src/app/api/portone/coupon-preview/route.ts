import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { checkRateLimit } from '@/lib/rateLimit';
import { MODULE_CATALOG, MODULE_IDS } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { computeMidTermCharge } from '@/lib/billing/midTermProration';
import { validateAndCalculateExtraSeats } from '@/lib/billing/seatPurchase';
import { prepareCouponDiscount } from '@/lib/billing/coupons/serverCouponPrepare';

const ALLOWED = new Set<string>(MODULE_IDS);

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isBillingOwner(authResult.uid, authResult.userData)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    const company_code = String(authResult.userData.company_code || '');
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rateLimit = await checkRateLimit(`portone_coupon_preview_${authResult.uid}`, 10, 60);
    if (!rateLimit.success) {
      return NextResponse.json({
        error: 'TOO_MANY_REQUESTS',
        message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
      }, { status: 429 });
    }

    const body = await request.json().catch(() => ({}));
    const { coupon_code, selectedModules, extraSeats } = body || {};

    if (!coupon_code || typeof coupon_code !== 'string') {
      return NextResponse.json({ error: 'COUPON_CODE_REQUIRED', message: '쿠폰 코드를 입력해 주세요.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const [pricingDocSnap, companySnap] = await Promise.all([
      adminDb.collection('SystemConfig').doc('Pricing').get(),
      adminDb.collection('Companies').doc(company_code).get(),
    ]);
    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, unknown>) : {};
    const companyData = companySnap.exists ? companySnap.data() : null;

    const selMods = selectedModules && typeof selectedModules === 'object' ? selectedModules : { core: true };
    const seatValidation = validateAndCalculateExtraSeats(selMods, extraSeats, pricingConfig);

    const modulePrices: Record<string, number> = {};
    const modules = MODULE_CATALOG.map((def) => {
      const rawPrice = pricingConfig[def.priceKey];
      const base = typeof rawPrice === 'number' ? rawPrice : def.price;
      const rawDiscount = pricingConfig[def.discountKey];
      const discount = typeof rawDiscount === 'number' ? rawDiscount : 0;
      const price = base * (1 - discount / 100);
      modulePrices[def.id] = price;
      return { id: def.id, price, required: false };
    });

    const totalResult = computeSubscriptionTotal(modules, selMods, 0, ALLOWED, seatValidation.seatAmount || 0);
    let baseAmount = totalResult.finalPrice;

    const midTermSelected = (companyData?.activeModules?.core?.status === 'ACTIVE' || companyData?.activeModules?.core?.status === 'TRIAL')
      ? { ...selMods, core: true }
      : selMods;
    const midCharge = computeMidTermCharge({
      companyData,
      selectedModules: midTermSelected as Record<string, unknown>,
      extraSeats: extraSeats || {},
      modules,
      allowed: ALLOWED,
      newSeatAmount: seatValidation.seatAmount || 0,
      pricingConfig,
      now: Date.now(),
    });
    if (midCharge.midTerm && !('error' in midCharge)) {
      baseAmount = midCharge.amount;
    }

    const couponRes = await prepareCouponDiscount({
      adminDb,
      couponCode: coupon_code,
      company_code,
      baseAmount,
      selectedModules: selMods,
      modulePrices,
      now: new Date(),
    });

    if (!couponRes.valid) {
      const isEnumerationRisk =
        couponRes.error === 'COUPON_NOT_FOUND' ||
        couponRes.error === 'COUPON_EXPIRED' ||
        couponRes.error === 'COUPON_INACTIVE' ||
        couponRes.error === 'COUPON_NOT_STARTED' ||
        couponRes.error === 'COUPON_INVALID';

      const error = isEnumerationRisk ? 'COUPON_INVALID' : (couponRes.error || 'COUPON_INVALID');
      const message = isEnumerationRisk
        ? '유효하지 않거나 만료된 쿠폰입니다.'
        : (couponRes.message || '유효하지 않은 쿠폰입니다.');

      return NextResponse.json({ error, message }, { status: couponRes.status || 400 });
    }

    return NextResponse.json({
      success: true,
      coupon_code: couponRes.couponCode,
      discount_amount: couponRes.discountAmount,
      base_amount: baseAmount,
      final_amount: couponRes.finalAmount,
    });
  } catch {
    return NextResponse.json({
      error: 'INTERNAL_ERROR',
      message: '쿠폰 확인 중 오류가 발생했습니다.',
    }, { status: 500 });
  }
}
