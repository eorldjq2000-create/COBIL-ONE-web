import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import crypto from 'crypto';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';

// billing/page.tsx 및 pay-with-credits의 MODULES 상수와 동일한 매핑
const MODULE_DEFAULTS: Record<string, { price: number; priceKey: string; discountKey: string; required?: boolean }> = {
  core:       { price: 10000, priceKey: 'priceCore',       discountKey: 'discountCore',       required: true },
  scm:        { price: 20000, priceKey: 'priceScm',        discountKey: 'discountScm' },
  production: { price: 25000, priceKey: 'priceProduction', discountKey: 'discountProduction' },
  sales:      { price: 20000, priceKey: 'priceSales',      discountKey: 'discountSales' },
  finance:    { price: 30000, priceKey: 'priceFinance',    discountKey: 'discountFinance' },
  hr:         { price: 20000, priceKey: 'priceHr',         discountKey: 'discountHr' },
  approval:   { price: 15000, priceKey: 'priceApproval',   discountKey: 'discountApproval' },
};

const ALLOWED = new Set(Object.keys(MODULE_DEFAULTS));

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

    const rawCredits = companyData.serviceCredits ?? (userData as any).serviceCredits ?? 0;

    const modules = Object.entries(MODULE_DEFAULTS).map(([id, def]) => {
      const unitPrice = (pricingConfig[def.priceKey] ?? def.price) * (1 - (pricingConfig[def.discountKey] ?? 0) / 100);
      return {
        id,
        price: unitPrice,
        required: def.required,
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
