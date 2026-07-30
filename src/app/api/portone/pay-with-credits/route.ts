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
    const { selectedModules, totalAmount } = await request.json();

    const companyCode = userData.company_code || uid;
    const adminDb = getAdminDb();

    // 1. 회사의 현재 크레딧 잔액 조회
    const companyRef = adminDb.collection('Companies').doc(companyCode);
    const companySnap = await companyRef.get();
    const companyData = companySnap.data() || {};

    const userRef = adminDb.collection('Users').doc(uid);
    const userSnap = await userRef.get();
    const userCredits = userSnap.data()?.serviceCredits || companyData.serviceCredits || 0;

    const amountToDeduct = Number(totalAmount);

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
        companyCode,
        company_code: companyCode,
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
        company_code: companyCode,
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
