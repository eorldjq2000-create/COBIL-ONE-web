import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { MODULE_CATALOG, MODULE_IDS, isPurchasable, missingRequiredModules } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal, normalizeCredits } from '@/lib/billing/subscriptionPricing';
import { validateAndCalculateExtraSeats, checkCapacityAgainstUsage, hashSubscriptionIdempotencyKey, hashRequestBody, unionPayerModuleAccess } from '@/lib/billing/seatPurchase';
import { buildActiveModules } from '@/lib/billing/activateModules';
import { tallySeats } from '@/lib/billing/seatPolicy';
import { computeMidTermCharge } from '@/lib/billing/midTermProration';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { parseBuyer } from '@/lib/billing/buyerType';
const ALLOWED = new Set<string>(MODULE_IDS);
export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const uid = String(authResult.uid || '');
    const userData: Record<string, unknown> = authResult.userData;
    const company_code = String(userData.company_code || '');
    if (!uid || !company_code) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!isBillingOwner(uid, userData)) return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    const body = await request.json().catch(() => ({}));
    const { selectedModules, extraSeats, is_business, brn } = body || {};
    
    let buyer;
    try {
      buyer = parseBuyer(userData, { is_business, brn });
    } catch (err: any) {
      const { message } = err;
      if (message === 'INVALID_BRN') return NextResponse.json({ error: 'INVALID_BRN', message: '사업자등록번호가 유효하지 않습니다.' }, { status: 400 });
      throw err;
    }
    if (!selectedModules || typeof selectedModules !== 'object' || Array.isArray(selectedModules)) {
      return NextResponse.json({ error: '선택된 모듈 정보가 올바르지 않습니다.' }, { status: 400 });
    }
    for (const k of Object.keys(selectedModules)) {
      if (!ALLOWED.has(k)) return NextResponse.json({ error: `Unknown module: ${k}` }, { status: 400 });
    }
    const selectedModuleIds = MODULE_IDS.filter((m) => Boolean(selectedModules[m]));
    if (selectedModuleIds.length === 0) return NextResponse.json({ error: '선택된 모듈이 없습니다.' }, { status: 400 });
    const idempotencyKey = request.headers.get('idempotency-key') || request.headers.get('Idempotency-Key');
    const validKey = !idempotencyKey || /^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey);
    if (!validKey || (extraSeats !== undefined && !idempotencyKey)) {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
    }
    const adminDb = getAdminDb();
    let idemDocId = '';
    let bodyHash = '';
    if (idempotencyKey) {
      idemDocId = hashSubscriptionIdempotencyKey(company_code, uid, idempotencyKey);
      bodyHash = hashRequestBody({ selectedModules, extraSeats: extraSeats ?? {} });
    }
    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const [pricingDocSnap, companySnap] = await Promise.all([pricingRef.get(), companyRef.get()]);
    if (!companySnap?.exists || companySnap.id !== company_code) {
      return NextResponse.json({ error: 'COMPANY_NOT_FOUND', message: '회사 정보를 찾을 수 없습니다.' }, { status: 409 });
    }
    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, unknown>) : {};
    const companyData = companySnap.data() || {};
    if (missingRequiredModules(selectedModules, companyData.activeModules).length > 0) return NextResponse.json({ error: 'CORE_MODULE_REQUIRED', message: '기본 모듈은 모든 구독에 필수입니다.' }, { status: 400 });
    for (const modId of selectedModuleIds) {
      if (!isPurchasable(modId, companyData.activeModules)) {
        return NextResponse.json({ error: 'MODULE_NOT_FOR_SALE', module: modId }, { status: 400 });
      }
    }
    const seatValidation = validateAndCalculateExtraSeats(selectedModules, extraSeats, pricingConfig);
    if (!seatValidation.valid) return NextResponse.json({ error: seatValidation.error, module: seatValidation.module, message: seatValidation.message }, { status: seatValidation.status || 400 });
    // 구매 후 정원 검사 (SEAT_BELOW_ASSIGNED - 3차 1번: extraSeats 유무와 무관하게 항상 검사)
    const [uSnap, iSnap] = await Promise.all([adminDb.collection('Users').where('company_code', '==', company_code).get(), adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING').get()]);
    const usersList = (uSnap.docs || []).map((d) => ({ ...d.data(), uid: d.id }));
    const invitesList = (iSnap.docs || []).map((d) => ({ ...d.data(), id: d.id }));
    const candCompany = { ...companyData, subscriptionStatus: 'ACTIVE', activeModules: buildActiveModules(selectedModules, new Date().toISOString()) };
    const capCheck = checkCapacityAgainstUsage(selectedModules, seatValidation.extraSeats, companyData, pricingConfig, tallySeats(unionPayerModuleAccess(usersList, uid, selectedModuleIds), invitesList, selectedModuleIds, candCompany, Date.now()));
    if (!capCheck.ok) return NextResponse.json({ error: 'SEAT_BELOW_ASSIGNED', module: capCheck.failedModule, capacity: capCheck.capacity, required: capCheck.required }, { status: 409 });
    const rawCredits = companyData.serviceCredits ?? 0;
    const modules = MODULE_CATALOG.map((def) => {
      const rawPrice = pricingConfig[def.priceKey];
      const base = typeof rawPrice === 'number' ? rawPrice : def.price;
      const rawDiscount = pricingConfig[def.discountKey];
      const discount = typeof rawDiscount === 'number' ? rawDiscount : 0;
      return { id: def.id, price: base * (1 - discount / 100), required: false };
    });
    const totalResult = computeSubscriptionTotal(modules, selectedModules, rawCredits, ALLOWED, seatValidation.seatAmount);
    if (totalResult.invalid) {
      return NextResponse.json({ error: totalResult.invalidReason || 'Invalid subscription request' }, { status: 400 });
    }
    let finalAmount = totalResult.finalPrice, appliedCredits = totalResult.appliedCredits;
    let midTerm = false, midTermEndDate: string | undefined, proratedFromMonthly: number | undefined;
    const midTermSelected = (companyData.activeModules?.core?.status === 'ACTIVE' || companyData.activeModules?.core?.status === 'TRIAL') ? { ...selectedModules, core: true } : selectedModules;
    const midCharge = computeMidTermCharge({
      companyData, selectedModules: midTermSelected as Record<string, unknown>, extraSeats: extraSeats || {}, modules, allowed: ALLOWED,
      newSeatAmount: seatValidation.seatAmount, pricingConfig, now: Date.now()
    });
    if (midCharge.midTerm) {
      if ('error' in midCharge) return NextResponse.json({ error: 'MIDTERM_DOWNGRADE' }, { status: 409 });
      midTerm = true;
      const amt = midCharge.amount;
      appliedCredits = Math.min(normalizeCredits(rawCredits), amt);
      finalAmount = amt - appliedCredits;
      midTermEndDate = midCharge.endDate.toISOString();
      proratedFromMonthly = midCharge.proratedFromMonthly;
    }
    if (finalAmount <= 0) return NextResponse.json({ error: 'Use pay-with-credits' }, { status: 400 });
    const paymentId = `subscription_${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    // 멱등 조회·진행 중 결제 재시도·SUPERSEDED 처리 등을 트랜잭션으로 (3~4회 읽기/쓰기)
    type TxOutcome = { type: 'REUSED' } | { type: 'CHANGED' } | { type: 'SUCCESS'; response: unknown } | { type: 'OK'; paymentId: string; amount: number; mid_term?: boolean; mid_term_end_date?: string; };
    let txOutcome: TxOutcome;
    try {
      txOutcome = await adminDb.runTransaction(async (tx): Promise<TxOutcome> => {
        const idemRef = (idempotencyKey && idemDocId) ? adminDb.collection('IdempotencyKeys').doc(idemDocId) : null;
        const idemSnap = idemRef ? await tx.get(idemRef) : null;
        if (idemSnap?.exists) {
          const d = idemSnap.data() || {};
          if (d.body_hash !== bodyHash) return { type: 'REUSED' };
          if (d.status === 'SUCCESS') {
            return { type: 'SUCCESS', response: d.response || { success: true, paymentId: d.payment_id, amount: d.amount } };
          }
          if (d.status === 'PENDING' && d.payment_id) {
            const pSnap = await tx.get(adminDb.collection('PendingPayments').doc(d.payment_id));
            const p = pSnap.data() || {};
            const exp = p.expires_at ? new Date(p.expires_at.toDate?.() || p.expires_at).getTime() : 0;
            if (pSnap.exists && p.status === 'PENDING' && exp > Date.now()) {
              return { type: 'OK', paymentId: d.payment_id, amount: d.amount, mid_term: p.mid_term, mid_term_end_date: p.mid_term_end_date };
            }
          }
        }
        const cSnap = await tx.get(companyRef);
        const cData = cSnap.data() || {};
        // 금액은 트랜잭션 밖 companyData 로 계산했다 — 그 사이 구독이 바뀌었으면 낡은 금액으로 pending 을 만들지 않는다.
        if (Number(cData.subscription_revision ?? 0) !== Number(companyData.subscription_revision ?? 0)) return { type: 'CHANGED' };
        const prevPendingId = cData.pending_payment_id;
        const prevPendingRef = prevPendingId ? adminDb.collection('PendingPayments').doc(prevPendingId) : null;
        const prevSnap = prevPendingRef ? await tx.get(prevPendingRef) : null;
        const pendingRef = adminDb.collection('PendingPayments').doc(paymentId);
        const pendingDataToSave: any = {
          type: 'subscription', paymentId, amount: finalAmount, amount_source: 'server',
          uid, company_code, selectedModules, extra_seats: seatValidation.extraSeats,
          seat_unit_prices: seatValidation.seatUnitPrices, seat_amount: seatValidation.seatAmount,
          pricing_version: seatValidation.pricingVersion, subscription_revision: Number(cData.subscription_revision ?? 0),
          invite_quota_rev: Number(cData.invite_quota_rev ?? 0), idempotency_doc_id: idemDocId || null,
          status: 'PENDING', credits_applied: appliedCredits, planType: 'CUSTOM_MODULES', expires_at: expiresAt,
          created_at: FieldValue.serverTimestamp(), buyer_type: buyer.type, ...(buyer.brn && { buyer_brn: buyer.brn }),
          ...(midTerm && { mid_term: true, mid_term_end_date: midTermEndDate, prorated_from_monthly: proratedFromMonthly })
        };
        tx.create(pendingRef, pendingDataToSave);
        if (prevPendingRef && prevSnap?.exists && prevSnap.data()?.status === 'PENDING') {
          tx.update(prevPendingRef, { status: 'SUPERSEDED', superseded_by: paymentId, updated_at: new Date() });
        }
        const companyUpdate: any = { pending_payment_id: paymentId, updated_at: new Date() };
        if (buyer.type === 'BUSINESS') {
          companyUpdate.buyer_profile = { type: 'BUSINESS', brn: buyer.brn, confirmed_at: FieldValue.serverTimestamp(), confirmed_by: uid };
        }
        tx.update(companyRef, companyUpdate);
        if (idemRef) {
          tx.set(idemRef, {
            idempotency_key: idempotencyKey, body_hash: bodyHash, payment_id: paymentId,
            amount: finalAmount, status: 'PENDING', company_code, uid,
            created_at: FieldValue.serverTimestamp(), expires_at: expiresAt,
          });
        }
        return { type: 'OK', paymentId, amount: finalAmount, mid_term: midTerm, mid_term_end_date: midTermEndDate };
      });
    } catch (txError: unknown) {
      if ((txError as { code?: number })?.code === 6) {
        return NextResponse.json({ error: 'Payment already exists' }, { status: 409 });
      }
      throw txError;
    }
    if (txOutcome.type === 'REUSED') {
      return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REUSED', message: '동일한 멱등 키에 다른 요청 본문' }, { status: 409 });
    }
    if (txOutcome.type === 'CHANGED') {
      return NextResponse.json({ error: 'SUBSCRIPTION_CHANGED' }, { status: 409 });
    }
    if (txOutcome.type === 'SUCCESS') return NextResponse.json(txOutcome.response);
    const resPayload: any = { success: true, paymentId: txOutcome.paymentId, amount: txOutcome.amount };
    if (txOutcome.type === 'OK' && txOutcome.mid_term) {
      resPayload.mid_term = true;
      resPayload.mid_term_end_date = txOutcome.mid_term_end_date;
    }
    return NextResponse.json(resPayload);
  } catch (error: unknown) {
    return apiError(error);
  }
}
