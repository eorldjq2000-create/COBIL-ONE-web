import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { computeSubscriptionTotal, normalizeCredits } from '@/lib/billing/subscriptionPricing';
import { toPurchasedModules } from '@/lib/billing/purchasedModules';

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();

class InsufficientCreditsError extends Error {
  name = 'InsufficientCreditsError';
}

class InvalidSubscriptionError extends Error {
  name = 'InvalidSubscriptionError';
}

// billing/page.tsx의 MODULES 상수와 동일한 매핑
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
      return NextResponse.json({ error: authResult.error || '인증 실패' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    if (userData.role !== 'master') {
      return NextResponse.json({ error: '결제 관리 권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const { selectedModules, idempotencyKey } = body || {};

    if (!idempotencyKey || typeof idempotencyKey !== 'string') {
      return NextResponse.json({ error: 'idempotencyKey is required' }, { status: 400 });
    }

    const company_code = userData.company_code || uid;
    const adminDb = getAdminDb();

    // [Idempotency]
    const lockRef = adminDb.collection('IdempotencyKeys').doc(idempotencyKey);
    try {
      await lockRef.create({
        created_at: new Date().toISOString(),
        action: 'portone_pay_with_credits',
      });
    } catch (err: any) {
      if (err.code === 6) { // ALREADY_EXISTS
        return NextResponse.json({ message: 'Already processed' }, { status: 200 });
      }
      throw err;
    }

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const userRef = adminDb.collection('Users').doc(uid);
    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');

    try {
      const txResult = await adminDb.runTransaction(async (tx) => {
        // (1) 읽기를 전부 먼저 한다 — Firestore 트랜잭션 규칙
        const companySnap = await tx.get(companyRef);
        const userSnap = await tx.get(userRef);
        const pricingDocSnap = await tx.get(pricingRef);

        const companyData = companySnap.data() || {};
        const rawCredits = companyData.serviceCredits ?? 0;
        const credits = normalizeCredits(rawCredits);

        const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, any>) : {};

        const modules = Object.entries(MODULE_DEFAULTS).map(([id, def]) => {
          const unitPrice = (pricingConfig[def.priceKey] ?? def.price) * (1 - (pricingConfig[def.discountKey] ?? 0) / 100);
          return { id, price: unitPrice, required: def.required };
        });

        let totalResult;
        try {
          totalResult = computeSubscriptionTotal(modules, selectedModules, rawCredits, ALLOWED);
        } catch (err: any) {
          throw new InvalidSubscriptionError(err.message || 'Invalid subscription request');
        }

        if (totalResult.invalidModules.length > 0) {
          throw new InvalidSubscriptionError(`Unknown module: ${totalResult.invalidModules[0]}`);
        }

        if (totalResult.invalid) {
          throw new InvalidSubscriptionError(totalResult.invalidReason || 'Invalid subscription request');
        }

        const amountToDeduct = totalResult.discountedPrice;
        if (amountToDeduct <= 0) {
          throw new InvalidSubscriptionError('Invalid subscription amount');
        }

        // (2) 잔액 검사 — 트랜잭션 안에서 수행
        if (credits < amountToDeduct) {
          throw new InsufficientCreditsError(
            `보유 크레딧(${formatCurrency(credits)})이 결제 금액(${formatCurrency(amountToDeduct)})보다 부족합니다.`
          );
        }

        // (3) 쓰기
        const remainingCredits = credits - amountToDeduct;
        const now = new Date().toISOString();

        const activeModulesData: Record<string, any> = {};
        if (selectedModules) {
          Object.keys(selectedModules).forEach(modId => {
            if (selectedModules[modId]) {
              activeModulesData[modId] = { status: 'ACTIVE', activated_at: now };
            }
          });
        }

        tx.set(companyRef, {
          serviceCredits: remainingCredits,
          activeModules: activeModulesData,
          planType: 'CUSTOM_MODULES',
          updated_at: now,
        }, { merge: true });

        tx.set(userRef, {
          serviceCredits: remainingCredits,
          activeModules: activeModulesData,
          planType: 'CUSTOM_MODULES',
          updated_at: now,
        }, { merge: true });

        const paymentHistoryRef = adminDb.collection('PaymentHistory').doc();
        tx.set(paymentHistoryRef, {
          uid,
          user_id: uid,
          company_code: company_code,
          amount: amountToDeduct,
          payMethod: 'SERVICE_CREDITS',
          description: 'SLA 보유 크레딧 100% 전액 차감 모듈 구독',
          status: 'success',
          created_at: new Date(),
        });

        const creditPaymentId = `CREDIT_${Date.now()}`;
        const paymentRef = adminDb.collection('payments').doc();
        tx.set(paymentRef, {
          payment_id: creditPaymentId,
          paymentId: creditPaymentId,
          uid,
          user_id: uid,
          company_code: company_code,
          amount: amountToDeduct,
          purchased_modules: toPurchasedModules(selectedModules),
          provider: 'credits',
          pay_method: 'SERVICE_CREDITS',
          payMethod: 'SERVICE_CREDITS',
          description: 'SLA 보유 크레딧 100% 전액 차감 모듈 구독',
          status: 'success',
          plan_type: 'CUSTOM_MODULES',
          created_at: new Date(),
        });

        return { remainingCredits, amountToDeduct };
      });

      return NextResponse.json({
        success: true,
        message: `보유 크레딧 ${formatCurrency(txResult.amountToDeduct)}이 차감되어 모듈 구독이 100% 완료되었습니다!`,
        remainingCredits: txResult.remainingCredits,
      });
    } catch (error: any) {
      if (error instanceof InsufficientCreditsError) {
        await lockRef.delete();
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      if (error instanceof InvalidSubscriptionError) {
        await lockRef.delete();
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      // 커밋 여부를 모르는 오류(예: 커밋 뒤 DEADLINE_EXCEEDED)에서는 락을 남긴다 — 지우면 같은 키 재요청이 이중 차감될 수 있다(fail-closed).
      return apiError(error);
    }
  } catch (error: any) {
    return apiError(error);
  }
}
