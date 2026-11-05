import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { MODULE_CATALOG, MODULE_IDS, ADDON_CATALOG, ADDON_IDS, isPurchasable, missingRequiredModules } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal, normalizeCredits } from '@/lib/billing/subscriptionPricing';
import { validateAndCalculateExtraSeats, checkCapacityAgainstUsage, hashSubscriptionIdempotencyKey, hashRequestBody, unionPayerModuleAccess } from '@/lib/billing/seatPurchase';
import { buildActiveModules } from '@/lib/billing/activateModules';
import { tallySeats } from '@/lib/billing/seatPolicy';
import { computeMidTermCharge } from '@/lib/billing/midTermProration';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { parseBuyer } from '@/lib/billing/buyerType';
import { prepareCouponDiscount } from '@/lib/billing/coupons/serverCouponPrepare';
import { normalizeCouponError, checkCouponRateLimit } from '@/lib/billing/coupons/couponErrorNormalize';
import { runPrepareSubscriptionTx } from '@/lib/billing/coupons/prepareSubscriptionTx';

const ALLOWED = new Set<string>([...MODULE_IDS, ...ADDON_IDS]);

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const uid = String(authResult.uid || ''), userData: Record<string, unknown> = authResult.userData;
    const company_code = String(userData.company_code || '');
    if (!uid || !company_code) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isBillingOwner(uid, userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });

    const body = await request.json().catch(() => ({}));
    const { selectedModules, extraSeats, is_business, brn, coupon_code } = body || {};

    let buyer: any;
    try {
      buyer = parseBuyer(userData, { is_business, brn });
    } catch (err: any) {
      if (err?.message === 'INVALID_BRN') return NextResponse.json({ error: 'INVALID_BRN', message: '사업자등록번호가 유효하지 않습니다.' }, { status: 400 });
      throw err;
    }
    if (!selectedModules || typeof selectedModules !== 'object' || Array.isArray(selectedModules)) {
      return NextResponse.json({ error: '선택된 모듈 정보가 올바르지 않습니다.' }, { status: 400 });
    }
    for (const k of Object.keys(selectedModules)) {
      if (!ALLOWED.has(k)) return NextResponse.json({ error: `Unknown module: ${k}` }, { status: 400 });
    }
    const selectedModuleIds = MODULE_IDS.filter((m) => Boolean(selectedModules[m]));
    const selectedAddonIds = ADDON_IDS.filter((m) => Boolean(selectedModules[m]));
    if (selectedModuleIds.length === 0 && selectedAddonIds.length === 0) return NextResponse.json({ error: '선택된 모듈이 없습니다.' }, { status: 400 });

    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    const validKey = !idempotencyKey || /^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey);
    if (!validKey || (extraSeats !== undefined && !idempotencyKey)) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const [pricingDocSnap, companySnap] = await Promise.all([
      adminDb.collection('SystemConfig').doc('Pricing').get(),
      adminDb.collection('Companies').doc(company_code).get(),
    ]);
    if (!companySnap?.exists || companySnap.id !== company_code) {
      return NextResponse.json({ error: 'COMPANY_NOT_FOUND', message: '회사 정보를 찾을 수 없습니다.' }, { status: 409 });
    }

    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, unknown>) : {};
    const companyData = companySnap.data() || {};

    const rawAddonMap: Record<string, number> = body.addonQuantities || body.addon_quantities || {};
    const addonQuantitiesMap: Record<string, number> = {};
    let addonAmount = 0;
    for (const addon of ADDON_CATALOG) {
      const sel = selectedModules[addon.id];
      if (sel) {
        const rawQ = typeof rawAddonMap[addon.id] === 'number' ? rawAddonMap[addon.id]
          : typeof sel === 'number' ? sel
          : typeof sel === 'object' && sel !== null && 'qty' in sel ? Number((sel as { qty?: unknown }).qty)
          : (sel === true && companyData.activeModules?.[addon.id]?.status === 'ACTIVE' ? Number(companyData.activeModules[addon.id]?.qty || 1) : 1);
        const qty = Math.min(50, Math.max(1, Math.floor(rawQ || 1)));
        addonQuantitiesMap[addon.id] = qty;
        selectedModules[addon.id] = qty;
        const rawP = pricingConfig[addon.priceKey];
        const unitP = typeof rawP === 'number' && Number.isFinite(rawP) && rawP >= 0 ? rawP : addon.price;
        addonAmount += unitP * qty;
      }
    }

    const idemDocId = idempotencyKey ? hashSubscriptionIdempotencyKey(company_code, uid, idempotencyKey) : '';
    const bodyHash = idempotencyKey ? hashRequestBody({ selectedModules, extraSeats: extraSeats ?? {}, coupon_code, addonQuantities: addonQuantitiesMap }) : '';
    if (missingRequiredModules(selectedModules, companyData.activeModules).length > 0) {
      return NextResponse.json({ error: 'CORE_MODULE_REQUIRED', message: '기본 모듈은 모든 구독에 필수입니다.' }, { status: 400 });
    }
    for (const modId of [...selectedModuleIds, ...selectedAddonIds]) {
      if (!isPurchasable(modId, companyData.activeModules, selectedModules)) {
        return NextResponse.json({ error: 'MODULE_NOT_FOR_SALE', module: modId }, { status: 400 });
      }
    }

    const seatValidation = validateAndCalculateExtraSeats(selectedModules, extraSeats, pricingConfig);
    if (!seatValidation.valid) {
      return NextResponse.json({ error: seatValidation.error, module: seatValidation.module, message: seatValidation.message }, { status: seatValidation.status || 400 });
    }

    const [uSnap, iSnap] = await Promise.all([
      adminDb.collection('Users').where('company_code', '==', company_code).get(),
      adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING').get(),
    ]);
    const usersList = (uSnap.docs || []).map((d) => ({ ...d.data(), uid: d.id }));
    const invitesList = (iSnap.docs || []).map((d) => ({ ...d.data(), id: d.id }));
    const candCompany = { ...companyData, subscriptionStatus: 'ACTIVE', activeModules: buildActiveModules(selectedModules, new Date().toISOString(), addonQuantitiesMap) };
    const capCheck = checkCapacityAgainstUsage(selectedModules, seatValidation.extraSeats, companyData, pricingConfig, tallySeats(unionPayerModuleAccess(usersList, uid, selectedModuleIds), invitesList, selectedModuleIds, candCompany, Date.now()));
    if (!capCheck.ok) return NextResponse.json({ error: 'SEAT_BELOW_ASSIGNED', module: capCheck.failedModule, capacity: capCheck.capacity, required: capCheck.required }, { status: 409 });

    const rawCredits = companyData.serviceCredits ?? 0;
    const modulePrices: Record<string, number> = {};
    const modules = MODULE_CATALOG.map((def) => {
      const rawPrice = pricingConfig[def.priceKey], base = typeof rawPrice === 'number' ? rawPrice : def.price;
      const rawDiscount = pricingConfig[def.discountKey], discount = typeof rawDiscount === 'number' ? rawDiscount : 0;
      const price = base * (1 - discount / 100);
      modulePrices[def.id] = price;
      return { id: def.id, price, required: false };
    });

    const totalResult = computeSubscriptionTotal(modules, selectedModules, 0, ALLOWED, seatValidation.seatAmount);
    if (totalResult.invalid) return NextResponse.json({ error: totalResult.invalidReason || 'Invalid subscription request' }, { status: 400 });

    let billedBaseAmount = totalResult.finalPrice + addonAmount;
    let midTerm = false, midTermEndDate: string | undefined, proratedFromMonthly: number | undefined;
    const midTermSelected = (companyData.activeModules?.core?.status === 'ACTIVE' || companyData.activeModules?.core?.status === 'TRIAL') ? { ...selectedModules, core: true } : selectedModules;
    const midCharge = computeMidTermCharge({
      companyData, selectedModules: midTermSelected as Record<string, unknown>, extraSeats: extraSeats || {}, modules, allowed: ALLOWED,
      newSeatAmount: seatValidation.seatAmount, pricingConfig, now: Date.now(),
    });
    if (midCharge.midTerm) {
      if ('error' in midCharge) return NextResponse.json({ error: 'MIDTERM_DOWNGRADE' }, { status: 409 });
      midTerm = true;
      billedBaseAmount = midCharge.amount;
      midTermEndDate = midCharge.endDate.toISOString();
      proratedFromMonthly = midCharge.proratedFromMonthly;
    }

    if (coupon_code) {
      const rl = await checkCouponRateLimit(uid);
      if (!rl.success) {
        return NextResponse.json({ error: 'TOO_MANY_REQUESTS', message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }, { status: 429 });
      }
    }

    const couponRes = await prepareCouponDiscount({
      adminDb, couponCode: coupon_code, company_code, baseAmount: billedBaseAmount,
      selectedModules, modulePrices, now: new Date(),
    });
    if (!couponRes.valid) {
      const norm = normalizeCouponError(couponRes);
      return NextResponse.json({ error: norm.error, message: norm.message }, { status: norm.status });
    }

    const afterCoupon = Math.max(0, billedBaseAmount - couponRes.discountAmount);
    const appliedCredits = Math.min(normalizeCredits(rawCredits), afterCoupon);
    const finalAmount = afterCoupon - appliedCredits;

    if (finalAmount <= 0) return NextResponse.json({ error: 'Use pay-with-credits' }, { status: 400 });

    const paymentId = `subscription_${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    let txOutcome: any;
    try {
      txOutcome = await runPrepareSubscriptionTx({
        adminDb, company_code, uid, paymentId, finalAmount, rawSubTotal: billedBaseAmount, appliedCredits,
        selectedModules, seatValidation, buyer, midTerm, midTermEndDate, proratedFromMonthly,
        couponRes, companyData, idempotencyKey, idemDocId, bodyHash, expiresAt,
        addon_quantities: addonQuantitiesMap,
      });
    } catch (txError: unknown) {
      if ((txError as { code?: number })?.code === 6) {
        return NextResponse.json({ error: 'Payment already exists' }, { status: 409 });
      }
      throw txError;
    }

    if (txOutcome.type === 'REUSED') return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED', message: '동일한 멱등 키에 다른 요청 본문' }, { status: 409 });
    if (txOutcome.type === 'CHANGED') return NextResponse.json({ error: 'SUBSCRIPTION_CHANGED' }, { status: 409 });
    if (txOutcome.type === 'SUCCESS') return NextResponse.json(txOutcome.response);

    const resPayload: any = { success: true, paymentId: txOutcome.paymentId, amount: txOutcome.amount };
    if (couponRes.couponCode) {
      resPayload.coupon_code = couponRes.couponCode;
      resPayload.discount_amount = couponRes.discountAmount;
    }
    if (txOutcome.type === 'OK' && txOutcome.mid_term) {
      resPayload.mid_term = true;
      resPayload.mid_term_end_date = txOutcome.mid_term_end_date;
    }
    return NextResponse.json(resPayload);
  } catch (error: unknown) {
    return apiError(error, '구독 결제 준비 중 오류가 발생했습니다.');
  }
}
