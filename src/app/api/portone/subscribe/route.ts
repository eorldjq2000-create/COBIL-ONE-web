import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { executeSubscribeTransaction } from './subscribeTransaction';
import { PendingPaymentData } from '@/types/payment';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { kstEndOfDayAfter } from '@/lib/kst';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    
    const { uid: authUid, userData } = authResult;
    const { billingKey, issueId: _issueId, orderId, amount } = await request.json();

    if (!billingKey || !orderId || !amount) {
      return NextResponse.json({ error: '필수 요청 정보가 누락되었습니다.' }, { status: 400 });
    }

    // 1. 임시 주문 정보 조회 및 금액 위변조 검증
    const pendingRef = getAdminDb().collection('PendingPayments').doc(orderId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ error: '해당 결제 요청 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pendingData = pendingSnap.data() as PendingPaymentData | undefined;

    if (pendingData?.status === 'SUCCESS') {
      return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }

    if (pendingData?.amount !== amount) {
      console.error(`Amount mismatch: expected ${pendingData?.amount}, got ${amount}`);
      return NextResponse.json({ error: '결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.' }, { status: 400 });
    }

    const { company_code, planType, uid, selectedPlan } = pendingData || {};
    if (!company_code || !uid) {
      return NextResponse.json({ error: '결제 정보가 올바르지 않습니다.' }, { status: 400 });
    }

    if (authUid !== uid || userData?.company_code !== company_code || userData?.role !== 'master') {
      return NextResponse.json({ error: '결제 권한이 일치하지 않습니다.' }, { status: 403 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    let newPlanType = planType || 'BASIC';
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

    // 2. 포트원 빌링키로 실제 첫 결제 요청 API 호출
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const paymentResponse = await fetchWithTimeout(`https://api.portone.io/payments/${paymentId}/billing-key`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        billingKey: billingKey,
        orderName: `코빌원 ${planType} 월간 정기구독`,
        amount: { total: amount },
        currency: 'KRW',
        customer: { id: uid }
      })
    }, 10000);

    if (!paymentResponse.ok) {
      const errorData = await paymentResponse.json();
      console.error('PortOne Billing Key Payment Error:', errorData);
      return NextResponse.json({ error: `빌링키 결제 실패: ${errorData.message || '알 수 없는 오류'}` }, { status: 400 });
    }

    const paymentData = await paymentResponse.json();
    const actualPayment = paymentData.payment || paymentData;
    
    const isSuccess = actualPayment.status === 'PAID' || !!actualPayment.paidAt || !!actualPayment.pgTxId;
    
    if (!isSuccess) {
      const failureReason = actualPayment.failure?.message || actualPayment.failure?.reason || '승인 거절';
      return NextResponse.json({ error: `정기결제 첫 승인 실패: ${failureReason} | 디버그: ${JSON.stringify(paymentData)}` }, { status: 400 });
    }

    const now = new Date();
    const endDate = kstEndOfDayAfter(now, { months: 1 });

    // 2.5. 다음 달 결제 예약 (Schedule) API 호출
    const nextPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_renew`;
    const scheduleResponse = await fetchWithTimeout(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        payment: {
          billingKey: billingKey,
          orderName: `코빌원 ${planType} 월간 정기구독 (자동연장)`,
          amount: { total: amount },
          currency: 'KRW',
          customer: { id: uid }
        },
        timeToPay: endDate.toISOString()
      })
    }, 10000);

    if (!scheduleResponse.ok) {
      const scheduleError = await scheduleResponse.json();
      console.error('PortOne Scheduling Error:', scheduleError);
    }

    // 3. Firestore 상태 업데이트 (트랜잭션)
    await executeSubscribeTransaction({
      db: getAdminDb(),
      orderId,
      company_code,
      uid,
      paymentId,
      nextPaymentId,
      amount,
      selectedPlan,
      newPlanType,
      billingKey,
      now,
      endDate,
      actualPayment,
    });

    return NextResponse.json({ message: '정기결제 설정 및 결제 성공' });

  } catch (error: any) {
    console.error('Subscription Exception:', error);
    try {
      if (error?.message === 'Already processed') {
         return NextResponse.json({ message: '이미 처리된 결제입니다.' });
      }
      return NextResponse.json({ error: `서버 내부 오류: ${error?.message || '알 수 없는 에러'}` }, { status: 500 });
    } catch (fallbackError: any) {
    return apiError(fallbackError);
  }
  }
}
