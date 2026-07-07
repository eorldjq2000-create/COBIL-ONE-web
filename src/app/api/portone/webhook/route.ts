import { NextResponse } from 'next/server';
import { adminDb as db } from '@/lib/firebase-admin'; // Using admin SDK for backend

export async function POST(request: Request) {
  try {
    const { type, data } = await request.json();

    // 포트원 결제 상태 변경 이벤트인지 확인
    if (type !== 'Transaction.StatusChanged' && type !== 'Payment.StatusChanged') {
      return NextResponse.json({ message: 'Unhandled webhook type' }, { status: 200 });
    }

    const paymentId = data?.paymentId;
    if (!paymentId) {
      return NextResponse.json({ error: 'Missing paymentId in webhook' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set in environment variables');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. 포트원 결제 단건 조회 API 호출 (웹훅 데이터 위조 방지)
    const response = await fetch(`https://api.portone.io/payments/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to verify payment with PortOne' }, { status: 400 });
    }

    const paymentData = await response.json();
    
    // 2. 결제 상태 확인
    if (paymentData.status !== 'PAID') {
      return NextResponse.json({ message: 'Not a paid transaction' }, { status: 200 });
    }

    const amountPaid = paymentData.amount.total;

    // 3. Firestore PendingPayments 조회 및 금액 비교
    const pendingRef = db.collection('PendingPayments').doc(paymentId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ message: 'Pending payment not found. Ignore.' }, { status: 200 });
    }

    const pendingData = pendingSnap.data();

    // 이미 처리된 결제는 Idempotency 보장으로 무시
    if (pendingData?.status === 'SUCCESS') {
      return NextResponse.json({ message: 'Already processed payment' }, { status: 200 });
    }

    if (pendingData?.amount !== amountPaid) {
      console.error(`Amount mismatch in webhook: expected ${pendingData?.amount}, got ${amountPaid}`);
      return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
    }

    const { company_code, planType, uid, selectedPlan, billingCycle } = pendingData as any;

    let newPlanType = planType || 'BASIC';
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

    const now = new Date();
    const endDate = new Date();
    if (billingCycle === 'YEARLY') {
      endDate.setFullYear(endDate.getFullYear() + 1);
    } else {
      endDate.setMonth(endDate.getMonth() + 1);
    }

    // 4. Firestore 상태 업데이트 (트랜잭션)
    await db.runTransaction(async (transaction) => {
      const pRef = db.collection('PendingPayments').doc(paymentId);
      const cRef = db.collection('Companies').doc(company_code);
      const uRef = db.collection('Users').doc(uid);
      const paymentRef = db.collection('payments').doc(paymentId);
      
      const pDoc = await transaction.get(pRef);
      if (pDoc.data()?.status === 'SUCCESS') {
        throw new Error('Already processed');
      }

      // PendingPayments 상태 변경
      transaction.update(pRef, { status: 'SUCCESS', verifiedAt: now, verifiedBy: 'webhook' });

      // Companies 요금제 업데이트
      transaction.update(cRef, { 
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate,
        billingCycle: billingCycle || 'MONTHLY',
        updatedAt: now
      });

      // Users 요금제 업데이트
      transaction.update(uRef, {
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_status: "active",
        subscription_end_date: endDate,
        billingCycle: billingCycle || 'MONTHLY',
        updatedAt: now
      });

      // 결제 기록 생성
      transaction.set(paymentRef, {
        payment_id: paymentId,
        order_id: paymentId,
        user_id: uid,
        company_code: company_code,
        amount: amountPaid,
        plan_type: newPlanType,
        billing_cycle: billingCycle || 'MONTHLY',
        status: "success",
        provider: "portone_v2",
        portone_data: paymentData,
        created_at: now
      });
    });

    return NextResponse.json({ message: 'Webhook processed successfully' }, { status: 200 });

  } catch (error: any) {
    console.error('Webhook Processing Exception:', error);
    if (error.message === 'Already processed') {
       return NextResponse.json({ message: 'Already processed payment' }, { status: 200 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
