import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { MODULE_CATALOG, MODULE_IDS } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { validateAndCalculateExtraSeats } from '@/lib/billing/seatPurchase';
import { prepareCouponDiscount } from '@/lib/billing/coupons/serverCouponPrepare';

const ALLOWED = new Set<string>(MODULE_IDS);

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const company_code = String(authResult.userData.company_code || '');
    if (!company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { coupon_code, selectedModules, extraSeats } = body || {};

    if (!coupon_code || typeof coupon_code !== 'string') {
      return NextResponse.json({ error: 'COUPON_CODE_REQUIRED', message: '쿠폰 코드를 입력해 주세요.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const pricingDocSnap = await adminDb.collection('SystemConfig').doc('Pricing').get();
    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, unknown>) : {};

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
    const baseAmount = totalResult.finalPrice;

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
      return NextResponse.json({
        error: couponRes.error || 'COUPON_INVALID',
        message: couponRes.message || '유효하지 않은 쿠폰입니다.',
      }, { status: couponRes.status || 400 });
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
