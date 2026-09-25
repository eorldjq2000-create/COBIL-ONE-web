import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin'; // Using admin SDK for backend
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { PendingPaymentData } from '@/types/payment';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyUser } from '@/lib/api-auth';
import { kstEndOfDayAfter } from '@/lib/kst';
import { toPurchasedModules } from '@/lib/billing/purchasedModules';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const { paymentId } = await request.json();

    if (!paymentId) {
      return NextResponse.json({ error: '결제 ID가 없습니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set in environment variables');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. 포트원 결제 단건 조회 API 호출
    const response = await fetchWithTimeout(`https://api.portone.io/payments/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
    }, 10000);

    if (!response.ok) {
      const errorData = await response.json();
      console.error('PortOne Verify Error:', errorData);
      return NextResponse.json({ error: '결제 검증에 실패했습니다.' }, { status: 400 });
    }

    const paymentData = await response.json();
    
    // 2. 결제 상태 확인
    if (paymentData.status !== 'PAID') {
      return NextResponse.json({ error: '결제가 완료되지 않았습니다.' }, { status: 400 });
    }

    const amountPaid = paymentData.amount.total;

    // 3. Firestore PendingPayments 조회 및 금액 비교
    const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ error: '해당 결제 요청 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pendingData = pendingSnap.data() as (PendingPaymentData & { type?: string; amount_source?: string }) | undefined;

    if (pendingData?.uid && authResult.uid !== pendingData.uid) {
      return NextResponse.json({ error: '이 결제 건에 대한 권한이 없습니다.' }, { status: 403 });
    }

    if (pendingData?.company_code !== authResult.userData?.company_code) {
      return NextResponse.json({ error: '이 결제 건에 대한 권한이 없습니다.' }, { status: 403 });
    }

    if (pendingData?.type === 'ai_token_purchase') {
      return NextResponse.json({ error: '토큰 구매 결제는 이 경로로 확정할 수 없습니다.' }, { status: 400 });
    }

    if (pendingData?.status === 'SUCCESS') {
      return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }

    if (pendingData?.amount_source !== 'server') {
      return NextResponse.json({ error: '결제 정보가 올바르지 않습니다.' }, { status: 400 });
    }

    if (paymentData.currency !== 'KRW') {
      return NextResponse.json({ error: '결제 통화가 올바르지 않습니다.' }, { status: 400 });
    }

    const expectedStoreId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    if (expectedStoreId && paymentData.storeId && paymentData.storeId !== expectedStoreId) {
      return NextResponse.json({ error: '결제 정보가 올바르지 않습니다.' }, { status: 400 });
    }
    // 결제 조회 자체가 우리 API 시크릿으로 이뤄져 다른 상점 결제는 조회되지 않는다

    if (pendingData?.amount !== amountPaid) {
      console.error(`Amount mismatch: expected ${pendingData?.amount}, got ${amountPaid}`);
      return NextResponse.json({ error: '결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.' }, { status: 400 });
    }

    const { company_code, planType, uid, selectedPlan, billingCycle, selectedModules } = pendingData || {};
    if (!company_code || !uid) {
      return NextResponse.json({ error: '결제 정보가 올바르지 않습니다.' }, { status: 400 });
    }

    if (uid) {
      const rateLimit = await checkRateLimit(`portone_verify_${uid}`, 10, 3600);
      if (!rateLimit.success) {
        return NextResponse.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
      }
    }

    let newPlanType = planType || 'CUSTOM_MODULES';
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

    const now = new Date();
    const endDate = kstEndOfDayAfter(now, { months: 1 });

    const activeModulesData: Record<string, any> = {};
    if (selectedModules) {
      Object.keys(selectedModules).forEach(modId => {
        if (selectedModules[modId]) {
          activeModulesData[modId] = { status: 'ACTIVE', activated_at: now.toISOString() };
        }
      });
    }

    // 4. Firestore 상태 업데이트 (트랜잭션)
    await getAdminDb().runTransaction(async (transaction: FirebaseFirestore.Transaction) => {
      const pRef = getAdminDb().collection('PendingPayments').doc(paymentId);
      const cRef = getAdminDb().collection('Companies').doc(company_code);
      const uRef = getAdminDb().collection('Users').doc(uid);
      const paymentRef = getAdminDb().collection('payments').doc(paymentId);
      
      const pDoc = await transaction.get(pRef);
      if (pDoc.data()?.status === 'SUCCESS') {
        throw new Error('Already processed');
      }

      // PendingPayments 상태 변경
      transaction.update(pRef, { status: 'SUCCESS', verifiedAt: now });

      const updates: any = {
        maxStaff: selectedPlan || 5,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        updated_at: now
      };
      if (Object.keys(activeModulesData).length > 0) {
        updates.activeModules = activeModulesData;
      }

      // Companies 요금제 업데이트
      transaction.update(cRef, updates);

      // Users 요금제 업데이트
      transaction.update(uRef, {
        ...updates,
        subscription_status: "active"
      });

      // 결제 기록 생성
      transaction.set(paymentRef, {
        payment_id: paymentId,
        order_id: paymentId,
        user_id: uid,
        uid: uid,
        company_code: company_code,
        amount: amountPaid,
        plan_type: newPlanType,
        purchased_modules: toPurchasedModules(pDoc.data()?.selectedModules ?? selectedModules),
        billing_cycle: 'MONTHLY',
        status: "success",
        provider: "portone_v2",
        portone_data: paymentData,
        created_at: now
      });
    });

    return NextResponse.json({ message: '결제 검증 및 요금제 적용 완료' });

  } catch (error: any) {
    console.error('Payment Verification Exception:', error);
    try {
      if (error?.message === 'Already processed') {
         return NextResponse.json({ message: '이미 처리된 결제입니다.' });
      }
      return NextResponse.json({ error: `서버 내부 오류: ${error?.message || '알 수 없는 에러'}` }, { status: 500 });
    } catch (fallbackError) {
      return NextResponse.json({ error: '치명적인 서버 오류가 발생했습니다.' }, { status: 500 });
    }
  }
}
