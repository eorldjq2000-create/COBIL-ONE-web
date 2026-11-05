import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { normalizeCouponError, checkCouponRateLimit } from '@/lib/billing/coupons/couponErrorNormalize';
import { MODULE_CATALOG, MODULE_IDS, ADDON_IDS } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { computeMidTermCharge } from '@/lib/billing/midTermProration';
import { validateAndCalculateExtraSeats } from '@/lib/billing/seatPurchase';
import { prepareCouponDiscount } from '@/lib/billing/coupons/serverCouponPrepare';
import { normalizeAndSumAddons } from '@/app/api/portone/prepare-subscription/addonNormalization';

const ALLOWED = new Set<string>([...MODULE_IDS, ...ADDON_IDS]);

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

    const rateLimit = await checkCouponRateLimit(authResult.uid);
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

    const selMods: Record<string, any> = selectedModules && typeof selectedModules === 'object' ? { ...selectedModules } : { core: true };
    const { addonQuantities: addonQuantitiesMap, addonAmount, selectedModules: normSelected } = normalizeAndSumAddons({
      selectedModules: selMods,
      addonQuantities: body?.addonQuantities || body?.addon_quantities,
      activeModules: companyData?.activeModules,
      pricingConfig,
    });
    for (const [k, v] of Object.entries(normSelected)) {
      selMods[k] = v;
    }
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
    let baseAmount = totalResult.finalPrice + addonAmount;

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
      activeModules: companyData?.activeModules,
      now: new Date(),
    });

    if (!couponRes.valid) {
      const norm = normalizeCouponError(couponRes);
      return NextResponse.json({ error: norm.error, message: norm.message }, { status: norm.status });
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
