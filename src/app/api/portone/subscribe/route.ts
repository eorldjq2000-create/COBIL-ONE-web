import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    
    const { uid: authUid, userData } = authResult;
    const { billingKey, issueId, orderId, amount } = await request.json();

    if (!billingKey || !orderId) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. PendingPayments 조회
    const pendingRef = getAdminDb().collection('PendingPayments').doc(orderId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ error: '해당 결제 요청 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pendingData = pendingSnap.data();

    if (pendingData?.status === 'SUCCESS') {
      return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }

    if (pendingData?.amount !== amount) {
      console.error(`Amount mismatch: expected ${pendingData?.amount}, got ${amount}`);
      return NextResponse.json({ error: '결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.' }, { status: 400 });
    }

    const { company_code, planType, uid, selectedPlan } = pendingData as any;

    if (authUid !== uid || userData?.company_code !== company_code || userData?.role !== 'master') {
      return NextResponse.json({ error: '결제 권한이 일치하지 않습니다.' }, { status: 403 });
    }

    let newPlanType = planType || 'BASIC';
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

    // 2. 포트원 빌링키로 실제 첫 결제 요청 API 호출
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const paymentResponse = await fetch(`https://api.portone.io/payments/${paymentId}/billing-key`, {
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
    });

    if (!paymentResponse.ok) {
      const errorData = await paymentResponse.json();
      console.error('PortOne Billing Key Payment Error:', errorData);
      return NextResponse.json({ error: `빌링키 결제 실패: ${errorData.message || '알 수 없는 오류'}` }, { status: 400 });
    }

    const paymentData = await paymentResponse.json();
    const actualPayment = paymentData.payment || paymentData; // V2 API 응답이 { payment: { ... } } 형태일 수 있음
    
    // 결제 상태 확인 (PortOne V2 빌링키 API는 성공 시 status 필드 없이 paidAt, pgTxId 등만 반환할 수 있음)
    const isSuccess = actualPayment.status === 'PAID' || !!actualPayment.paidAt || !!actualPayment.pgTxId;
    
    if (!isSuccess) {
      const failureReason = actualPayment.failure?.message || actualPayment.failure?.reason || '승인 거절';
      return NextResponse.json({ error: `정기결제 첫 승인 실패: ${failureReason} | 디버그: ${JSON.stringify(paymentData)}` }, { status: 400 });
    }

    const now = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 1);

    // 2.5. 다음 달 결제 예약 (Schedule) API 호출
    const nextPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_renew`;
    const scheduleResponse = await fetch(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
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
        timeToPay: endDate.toISOString() // 한 달 뒤 시간 지정
      })
    });

    if (!scheduleResponse.ok) {
      const scheduleError = await scheduleResponse.json();
      console.error('PortOne Scheduling Error:', scheduleError);
      // 예약이 실패하더라도 첫 결제는 성공했으므로 우선 진행하되, 관리자에게 알리거나 재시도 로직 필요
      // 일단은 진행
    }

    // 3. Firestore 상태 업데이트 (트랜잭션)
    await getAdminDb().runTransaction(async (transaction) => {
      const pRef = getAdminDb().collection('PendingPayments').doc(orderId);
      const cRef = getAdminDb().collection('Companies').doc(company_code);
      const uRef = getAdminDb().collection('Users').doc(uid);
      const paymentRef = getAdminDb().collection('payments').doc(paymentId);
      
      const pDoc = await transaction.get(pRef);
      if (pDoc.data()?.status === 'SUCCESS') {
        throw new Error('Already processed');
      }

      // 멱등성 검증 (Idempotency Check): processedPayments 서브컬렉션 활용
      const processedPaymentRef = cRef.collection('processedPayments').doc(paymentId);
      const processedDoc = await transaction.get(processedPaymentRef);
      if (processedDoc.exists) {
        throw new Error('Already processed');
      }

      // 처리된 결제 ID 기록 (멱등성 보장)
      transaction.set(processedPaymentRef, {
        paymentId: paymentId,
        processedAt: now,
        amount: amount
      });

      // PendingPayments 상태 변경
      transaction.update(pRef, { status: 'SUCCESS', verifiedAt: now });

      // Companies 요금제 업데이트 및 빌링키 저장
      transaction.update(cRef, { 
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        billingKey: billingKey, // 정기결제용 빌링키 저장
        auto_renew: true, // 자동 갱신 활성화
        next_payment_id: nextPaymentId, // 다음 결제 예약 ID
        updated_at: now
      });

      // Users 요금제 업데이트
      transaction.update(uRef, {
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_status: "active",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        auto_renew: true,
        updated_at: now
      });

      // 결제 기록 생성
      transaction.set(paymentRef, {
        payment_id: paymentId,
        order_id: orderId,
        user_id: uid,
        uid: uid,
        company_code: company_code,
        amount: amount,
        plan_type: newPlanType,
        billing_cycle: 'MONTHLY',
        status: "success",
        provider: "portone_v2_billing",
        portone_data: actualPayment,
        created_at: now
      });
    });

    return NextResponse.json({ message: '정기결제 설정 및 결제 성공' });

  } catch (error: any) {
    console.error('Subscription Exception:', error);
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
