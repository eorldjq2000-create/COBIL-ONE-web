import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import crypto from 'crypto';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { MODULE_CATALOG, MODULE_IDS, isPurchasable } from '@/lib/subscription/moduleCatalog';

const ALLOWED = new Set<string>(MODULE_IDS);

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const userData = authResult.userData;
    const company_code = userData.company_code;

    if (!uid || !company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (userData.role !== 'master') {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const { selectedModules } = body || {};

    if (!selectedModules || typeof selectedModules !== 'object' || Array.isArray(selectedModules)) {
      return NextResponse.json({ error: '선택된 모듈 정보가 올바르지 않습니다.' }, { status: 400 });
    }

    for (const k of Object.keys(selectedModules)) {
      if (!ALLOWED.has(k)) {
        return NextResponse.json({ error: `Unknown module: ${k}` }, { status: 400 });
      }
    }

    const selectedModuleIds = Object.keys(selectedModules).filter(
      (modId) => Boolean(selectedModules[modId])
    );

    if (selectedModuleIds.length === 0) {
      return NextResponse.json({ error: '선택된 모듈이 없습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');
    const companyRef = adminDb.collection('Companies').doc(company_code);

    const [pricingDocSnap, companySnap] = await Promise.all([
      pricingRef.get(),
      companyRef.get(),
    ]);

    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, any>) : {};
    const companyData = companySnap.exists ? (companySnap.data() || {}) : {};

    for (const modId of selectedModuleIds) {
      if (!isPurchasable(modId, companyData.activeModules)) {
        return NextResponse.json({ error: 'MODULE_NOT_FOR_SALE', module: modId }, { status: 400 });
      }
    }

    const rawCredits = companyData.serviceCredits ?? 0;

    const modules = MODULE_CATALOG.map((def) => {
      const unitPrice = (pricingConfig[def.priceKey] ?? def.price) * (1 - (pricingConfig[def.discountKey] ?? 0) / 100);
      return {
        id: def.id,
        price: unitPrice,
        required: false,
      };
    });

    let totalResult;
    try {
      totalResult = computeSubscriptionTotal(modules, selectedModules, rawCredits, ALLOWED);
    } catch (err: any) {
      return NextResponse.json({ error: err.message || 'Invalid subscription request' }, { status: 400 });
    }

    if (totalResult.invalidModules.length > 0) {
      return NextResponse.json({ error: `Unknown module: ${totalResult.invalidModules[0]}` }, { status: 400 });
    }

    if (totalResult.invalid) {
      return NextResponse.json({ error: totalResult.invalidReason || 'Invalid subscription request' }, { status: 400 });
    }

    const finalAmount = totalResult.finalPrice;
    if (finalAmount <= 0) {
      return NextResponse.json({ error: 'Use pay-with-credits' }, { status: 400 });
    }

    const paymentId = `subscription_${crypto.randomUUID()}`;
    const pendingRef = adminDb.collection('PendingPayments').doc(paymentId);

    try {
      await pendingRef.create({
        type: 'subscription',
        paymentId,
        amount: finalAmount,
        amount_source: 'server',
        uid,
        company_code,
        selectedModules,
        status: 'PENDING',
        credits_applied: totalResult.appliedCredits,
        created_at: FieldValue.serverTimestamp(),
      });
    } catch (err: any) {
      if (err?.code === 6) {
        return NextResponse.json({ error: 'Payment already exists' }, { status: 409 });
      }
      throw err;
    }

    return NextResponse.json({
      success: true,
      paymentId,
      amount: finalAmount,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
