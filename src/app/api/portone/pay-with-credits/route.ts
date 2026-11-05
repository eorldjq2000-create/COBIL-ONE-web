import { isBillingOwner } from '@/lib/billing/billingOwner';
import { computeMidTermCharge } from '@/lib/billing/midTermProration';
import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { computeSubscriptionTotal, normalizeCredits } from '@/lib/billing/subscriptionPricing';
import { MODULE_CATALOG, MODULE_IDS, ADDON_CATALOG, ADDON_IDS, isPurchasable, missingRequiredModules } from '@/lib/subscription/moduleCatalog';
import { validateAndCalculateExtraSeats, hashSubscriptionIdempotencyKey, hashRequestBody } from '@/lib/billing/seatPurchase';
import { applySubscriptionPayment } from '@/lib/billing/applySubscriptionPayment';
import { kstEndOfDayAfter } from '@/lib/kst';
import { computeRenewalEndDate, isSameModuleConfig } from '@/lib/billing/renewalEndDate';
const formatCurrency = (val: any) => Number(val || 0).toLocaleString();
class InsufficientCreditsError extends Error { name = 'InsufficientCreditsError'; }
class InvalidSubscriptionError extends Error { name = 'InvalidSubscriptionError'; }
class IdempotencyReusedError extends Error { name = 'IdempotencyReusedError'; }
class AddonRequiresCardError extends Error { name = 'AddonRequiresCardError'; }
class ModuleNotForSaleError extends Error { name = 'ModuleNotForSaleError'; constructor(public moduleId: string) { super(`MODULE_NOT_FOR_SALE: ${moduleId}`); } }
class SeatBelowAssignedError extends Error { name = 'SeatBelowAssignedError'; constructor(message: string, public module?: string, public capacity?: number, public required?: number) { super(message); } }
const ALLOWED = new Set<string>([...MODULE_IDS, ...ADDON_IDS]);
export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증 실패' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    if (!isBillingOwner(uid, userData)) {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }
    const body = await request.json().catch(() => ({}));
    const { selectedModules, extraSeats, idempotencyKey } = body || {};
    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return NextResponse.json({ error: 'idempotencyKey is required' }, { status: 400 });
    }

    const hasAddonInSelected = Object.entries(selectedModules || {}).some(([k, v]) => {
      if (!k.startsWith('addon_')) return false;
      if (v === false || v === null || v === undefined) return false;
      return true;
    });
    const rawAddonMap: Record<string, unknown> = body?.addonQuantities || body?.addon_quantities || {};
    const hasAddonInQuantities = Object.entries(rawAddonMap).some(([k, v]) => {
      if (!k.startsWith('addon_')) return false;
      if (v === false || v === null || v === undefined) return false;
      return true;
    });
    if (hasAddonInSelected || hasAddonInQuantities) {
      return NextResponse.json({
        error: 'ADDON_REQUIRES_CARD',
        message: '부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다',
      }, { status: 400 });
    }
    const company_code = userData.company_code || uid;
    const adminDb = getAdminDb();
    const bodyHash = hashRequestBody({ selectedModules, extraSeats: extraSeats ?? {} });
    const idemDocId = hashSubscriptionIdempotencyKey(company_code, uid, 'credits:' + idempotencyKey);
    const idemRef = adminDb.collection('IdempotencyKeys').doc(idemDocId);
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');
    const txResult = await adminDb.runTransaction(async (tx) => {
      // 1. 멱등성 검증 (REVIEW #7, #12 — 한 트랜잭션 내부)
      const idemSnap = await tx.get(idemRef);
      if (idemSnap.exists) {
        const idemData = idemSnap.data() || {};
        if (idemData.body_hash !== bodyHash) throw new IdempotencyReusedError();
        if (idemData.status === 'SUCCESS') return { alreadyProcessed: true, response: idemData.response };
      }
      // 2. 회사 및 가격 정보 조회 (모든 읽기)
      const companySnap = await tx.get(companyRef);
      const pricingDocSnap = await tx.get(pricingRef);
      const companyData = companySnap.data() || {};
      if (missingRequiredModules(selectedModules, companyData.activeModules).length > 0) throw new InvalidSubscriptionError('CORE_MODULE_REQUIRED');
      for (const modId of Object.keys(selectedModules || {})) {
        if (ALLOWED.has(modId) && selectedModules[modId] && !isPurchasable(modId, companyData.activeModules)) {
          throw new ModuleNotForSaleError(modId);
        }
      }
      const rawCredits = companyData.serviceCredits ?? 0;
      const credits = normalizeCredits(rawCredits);
      const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, any>) : {};
      let extraAmount = 0;
      let seatCalc: ReturnType<typeof validateAndCalculateExtraSeats> | undefined;
      if (extraSeats && typeof extraSeats === 'object') {
        seatCalc = validateAndCalculateExtraSeats(selectedModules || {}, extraSeats, pricingConfig);
        if (!seatCalc.valid) throw new InvalidSubscriptionError(seatCalc.error || 'Invalid extra seats');
        extraAmount = seatCalc.seatAmount;
      }
      const modules = MODULE_CATALOG.map((def) => {
        const unitPrice = (pricingConfig[def.priceKey] ?? def.price) * (1 - (pricingConfig[def.discountKey] ?? 0) / 100);
        return { id: def.id, price: unitPrice, required: false };
      });
      let totalResult;
      try {
        totalResult = computeSubscriptionTotal(modules, selectedModules, rawCredits, ALLOWED, extraAmount);
      } catch (err: any) {
        throw new InvalidSubscriptionError(err.message || 'Invalid subscription request');
      }
      if (totalResult.invalidModules.length > 0) {
        throw new InvalidSubscriptionError(`Unknown module: ${totalResult.invalidModules[0]}`);
      }
      if (totalResult.invalid) {
        throw new InvalidSubscriptionError(totalResult.invalidReason || 'Invalid subscription request');
      }
      let amountToDeduct = totalResult.discountedPrice + (totalResult.extraAmount || 0);
      const now = new Date();
      const isSameConfig = isSameModuleConfig(companyData, selectedModules, extraSeats);
      const rawEnd = companyData.subscription_end_date;
      const currentEnd = rawEnd?.toDate ? rawEnd.toDate() : (rawEnd ? new Date(rawEnd) : null);
      let endDate = isSameConfig ? computeRenewalEndDate(currentEnd, now, 1) : kstEndOfDayAfter(now, { months: 1 });
      const midTermSelected = (companyData.activeModules?.core?.status === 'ACTIVE' || companyData.activeModules?.core?.status === 'TRIAL') ? { ...selectedModules, core: true } : selectedModules;
      const midCharge = computeMidTermCharge({
        companyData, selectedModules: midTermSelected as Record<string, unknown>, extraSeats: extraSeats || {},
        modules, allowed: ALLOWED, newSeatAmount: seatCalc?.seatAmount || 0, pricingConfig, now: now.getTime()
      });
      const hasActiveAddon = Object.entries(companyData.activeModules || {}).some(
        ([k, v]: [string, any]) => k.startsWith('addon_') && v?.status === 'ACTIVE'
      );
      if (midCharge.midTerm) {
        if ('error' in midCharge) {
          throw new InvalidSubscriptionError('MIDTERM_DOWNGRADE');
        }
        amountToDeduct = midCharge.amount;
        endDate = midCharge.endDate;
      } else if (hasActiveAddon) {
        throw new AddonRequiresCardError('부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다');
      }
      if (amountToDeduct <= 0) throw new InvalidSubscriptionError('Invalid subscription amount');
      if (credits < amountToDeduct) {
        throw new InsufficientCreditsError(
          `보유 크레딧(${formatCurrency(credits)})이 결제 금액(${formatCurrency(amountToDeduct)})보다 부족합니다.`
        );
      }
      const remainingCredits = credits - amountToDeduct;
      const creditPaymentId = `CREDIT_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      // 3. applySubscriptionPayment 호출 (별도 개통 구현 삭제, REVIEW #3)
      const applyResult = await applySubscriptionPayment({
        db: adminDb,
        tx,
        paymentId: creditPaymentId,
        pendingData: {
          company_code, uid, amount: amountToDeduct, selectedModules,
          extra_seats: seatCalc?.extraSeats, seat_unit_prices: seatCalc?.seatUnitPrices,
          pricing_version: seatCalc?.pricingVersion, remainingCredits,
          mid_term: midCharge.midTerm === true,
          mid_term_end_date: midCharge.midTerm ? endDate.toISOString() : undefined,
          subscription_revision: Number(companyData.subscription_revision ?? 0),
          invite_quota_rev: Number(companyData.invite_quota_rev ?? 0),
        },
        now,
        endDate,
        provider: 'credits',
      });
      if (!applyResult.success) {
        if (applyResult.code === 'SEAT_BELOW_ASSIGNED') {
          throw new SeatBelowAssignedError(applyResult.message || 'SEAT_BELOW_ASSIGNED', applyResult.module, applyResult.capacity, applyResult.required);
        }
        throw new Error(applyResult.code || 'ACTIVATION_FAILED');
      }
      const paymentHistoryRef = adminDb.collection('PaymentHistory').doc();
      tx.set(paymentHistoryRef, {
        uid, user_id: uid, company_code, amount: amountToDeduct, payMethod: 'SERVICE_CREDITS',
        description: 'SLA 보유 크레딧 100% 전액 차감 모듈 구독', status: 'success', created_at: now,
      });
      const responsePayload = {
        success: true,
        message: `보유 크레딧 ${formatCurrency(amountToDeduct)}이 차감되어 모듈 구독이 100% 완료되었습니다!`,
        remainingCredits,
      };
      tx.set(idemRef, {
        status: 'SUCCESS',
        idempotency_key: idempotencyKey,
        body_hash: bodyHash,
        company_code,
        uid,
        payment_id: creditPaymentId,
        response: responsePayload,
        created_at: FieldValue.serverTimestamp(),
      });
      return { alreadyProcessed: false, response: responsePayload };
    });
    return NextResponse.json(txResult.response);
  } catch (error: any) {
    if (error instanceof AddonRequiresCardError || error?.message === 'ADDON_REQUIRES_CARD') {
      return NextResponse.json({
        error: 'ADDON_REQUIRES_CARD',
        message: '부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다',
      }, { status: 400 });
    }
    if (error instanceof IdempotencyReusedError) return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED', message: '동일한 멱등 키에 다른 요청 본문' }, { status: 409 });
    if (error instanceof InsufficientCreditsError || error instanceof InvalidSubscriptionError) {
      return NextResponse.json({ error: error.message }, { status: error.message === 'MIDTERM_DOWNGRADE' ? 409 : 400 });
    }
    if (error instanceof ModuleNotForSaleError) return NextResponse.json({ error: '현재 판매 중이지 않은 모듈이 포함되어 있습니다.', module: error.moduleId }, { status: 400 });
    if (error instanceof SeatBelowAssignedError || (error instanceof Error && error.message?.includes('SEAT_BELOW_ASSIGNED'))) {
      const s = error instanceof SeatBelowAssignedError ? error : undefined;
      return NextResponse.json({ error: 'SEAT_BELOW_ASSIGNED', message: '현재 배정 인원보다 적은 좌석으로 축소할 수 없습니다.', module: s?.module, capacity: s?.capacity, required: s?.required }, { status: 409 });
    }
    return apiError(error);
  }
}
