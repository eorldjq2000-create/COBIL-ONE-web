import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();


export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증 실패' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    const { selectedModules } = await request.json();

    const company_code = userData.company_code || uid;
    const adminDb = getAdminDb();

    // 1. 회사의 현재 크레딧 잔액 조회
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    const companyData = companySnap.data() || {};

    const userRef = adminDb.collection('Users').doc(uid);
    const userSnap = await userRef.get();
    const userCredits = userSnap.data()?.serviceCredits || companyData.serviceCredits || 0;

    // 서버 측 금액 재계산 (billing/page.tsx의 calculateTotal()과 동일 로직 — body의 totalAmount는 신뢰하지 않음)
    const pricingDocSnap = await adminDb.collection('SystemConfig').doc('Pricing').get();
    const pricingConfig = pricingDocSnap.exists ? (pricingDocSnap.data() as Record<string, any>) : {};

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

    // 선택된 모듈의 기본가 합산 (billing/page.tsx 122번 줄과 동일)
    const selectedModuleIds = selectedModules
      ? Object.keys(selectedModules).filter(modId => selectedModules[modId])
      : [];

    let basePrice = 0;
    for (const modId of selectedModuleIds) {
      const mod = MODULE_DEFAULTS[modId];
      if (!mod) continue;
      const unitPrice = (pricingConfig[mod.priceKey] ?? mod.price) * (1 - (pricingConfig[mod.discountKey] ?? 0) / 100);
      basePrice += unitPrice;
    }

    // 벌크 할인 (billing/page.tsx 122-130번 줄과 동일)
    const optionalSelectedCount = selectedModuleIds.filter(modId => !MODULE_DEFAULTS[modId]?.required).length;
    let discountRate = 0;
    if (optionalSelectedCount >= 6) {
      discountRate = 0.25;
    } else if (optionalSelectedCount >= 3) {
      discountRate = 0.10;
    }

    const discountAmount = Math.floor(basePrice * discountRate);
    const finalPrice = basePrice - discountAmount;
    const amountToDeduct = finalPrice;

    if (userCredits < amountToDeduct) {
      return NextResponse.json({
        error: `보유 크레딧(${formatCurrency(userCredits)})이 결제 금액(${formatCurrency(amountToDeduct)})보다 부족합니다.`
      }, { status: 400 });
    }

    // 2. 크레딧 차감 및 모듈 활성화 트랜잭션
    const remainingCredits = userCredits - amountToDeduct;
    const now = new Date().toISOString();

    const activeModulesData: Record<string, any> = {};
    if (selectedModules) {
      Object.keys(selectedModules).forEach(modId => {
        if (selectedModules[modId]) {
          activeModulesData[modId] = { status: 'ACTIVE', activated_at: now };
        }
      });
    }

    await Promise.all([
      companyRef.set({
        serviceCredits: remainingCredits,
        activeModules: activeModulesData,
        planType: 'CUSTOM_MODULES',
        updated_at: now
      }, { merge: true }),
      userRef.set({
        serviceCredits: remainingCredits,
        activeModules: activeModulesData,
        planType: 'CUSTOM_MODULES',
        updated_at: now
      }, { merge: true }),
      adminDb.collection('PaymentHistory').add({
        uid,
        user_id: uid,
        company_code: company_code,
        amount: amountToDeduct,
        payMethod: 'SERVICE_CREDITS',
        description: 'SLA 보유 크레딧 100% 전액 차감 모듈 구독',
        status: 'success',
        created_at: new Date()
      }),
      adminDb.collection('payments').add({
        payment_id: `CREDIT_${Date.now()}`,
        paymentId: `CREDIT_${Date.now()}`,
        uid,
        user_id: uid,
        company_code: company_code,
        amount: amountToDeduct,
        pay_method: 'SERVICE_CREDITS',
        payMethod: 'SERVICE_CREDITS',
        description: 'SLA 보유 크레딧 100% 전액 차감 모듈 구독',
        status: 'success',
        plan_type: 'CUSTOM_MODULES',
        created_at: new Date()
      })
    ]);

    return NextResponse.json({
      success: true,
      message: `보유 크레딧 ${formatCurrency(amountToDeduct)}이 차감되어 모듈 구독이 100% 완료되었습니다!`,
      remainingCredits
    });
  } catch (error: any) {
    console.error('Credit payment error:', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
