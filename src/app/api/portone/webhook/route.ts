import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin'; // Using admin SDK for backend
import { FieldValue } from 'firebase-admin/firestore';
import { verifyPortOneWebhookSignature } from './verify';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const webhookId = request.headers.get('webhook-id');
    const webhookTimestamp = request.headers.get('webhook-timestamp');
    const webhookSignature = request.headers.get('webhook-signature');

    const portoneSecret = process.env.PORTONE_API_SECRET;
    const webhookSecret = process.env.PORTONE_WEBHOOK_SECRET;

    // 0. 웹훅 시크릿 및 서명 검증 (PortOne V2 Svix HMAC-SHA256)
    const verification = verifyPortOneWebhookSignature({
      webhookId,
      webhookTimestamp,
      webhookSignature,
      rawBody,
      webhookSecret,
    });

    if (!verification.valid) {
      return NextResponse.json(
        { error: verification.error || 'Invalid webhook signature' },
        { status: verification.status || 401 }
      );
    }

    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const { type, data } = body;

    // 포트원 결제 상태 변경 이벤트인지 확인
    if (type !== 'Transaction.StatusChanged' && type !== 'Payment.StatusChanged') {
      return NextResponse.json({ message: 'Unhandled webhook type' }, { status: 200 });
    }

    const paymentId = data?.paymentId;
    if (!paymentId) {
      return NextResponse.json({ error: 'Missing paymentId in webhook' }, { status: 400 });
    }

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
    const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
    const pendingSnap = await pendingRef.get();

    let pendingData = null;

    if (!pendingSnap.exists) {
      // PendingPayments에 없다면, 이는 '예약된 정기결제(자동결제)'일 가능성이 높음.
      // paymentId로 결제 정보를 이미 포트원 API(paymentData)에서 가져왔으므로,
      // paymentData.customer.id (uid) 또는 customData를 활용해 해당 유저/회사를 찾습니다.
      const customerId = paymentData.customer?.id;
      
      if (!customerId) {
        return NextResponse.json({ message: 'Pending payment not found and no customerId in payment. Ignore.' }, { status: 200 });
      }

      // UID로 유저를 찾고, 해당 유저의 회사 코드를 가져옵니다.
      const userRef = getAdminDb().collection('Users').doc(customerId);
      const userSnap = await userRef.get();
      if (!userSnap.exists) {
        return NextResponse.json({ message: 'Customer not found. Ignore.' }, { status: 200 });
      }

      const company_code_found = userSnap.data()?.company_code;
      if (!company_code_found) {
        return NextResponse.json({ message: 'Company code not found. Ignore.' }, { status: 200 });
      }

      const companyRef = getAdminDb().collection('Companies').doc(company_code_found);
      const companySnap = await companyRef.get();
      if (!companySnap.exists) {
        return NextResponse.json({ message: 'Company not found. Ignore.' }, { status: 200 });
      }

      const companyData = companySnap.data();

      // 만약 정기구독 중이 아니거나 빌링키가 없다면 무시
      if (!companyData?.auto_renew || !companyData?.billingKey) {
        return NextResponse.json({ message: 'Company is not actively subscribed. Ignore.' }, { status: 200 });
      }

      pendingData = {
        company_code: company_code_found,
        planType: companyData.planType,
        uid: customerId,
        selectedPlan: companyData.maxStaff,
        billingCycle: 'MONTHLY',
        isRenewal: true, // 자동 연장임을 표시
        billingKey: companyData.billingKey
      };

    } else {
      pendingData = pendingSnap.data();

      // 이미 처리된 결제는 Idempotency 보장으로 무시
      if (pendingData?.status === 'SUCCESS') {
        return NextResponse.json({ message: 'Already processed payment' }, { status: 200 });
      }

      if (pendingData?.amount !== amountPaid) {
        console.error(`Amount mismatch in webhook: expected ${pendingData?.amount}, got ${amountPaid}`);
        return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
      }
    }

    // AI 토큰 충전 결제 처리 분기
    if (pendingData?.type === 'ai_token_purchase') {
      const { company_code, tokenAmount, uid, amount } = pendingData;
      await getAdminDb().runTransaction(async (transaction) => {
        const cRef = getAdminDb().collection('Companies').doc(company_code);
        const processedPaymentRef = cRef.collection('processedPayments').doc(paymentId);
        const processedDoc = await transaction.get(processedPaymentRef);
        if (processedDoc.exists) return;

        transaction.set(pendingRef, { status: 'SUCCESS', processedAt: FieldValue.serverTimestamp() }, { merge: true });
        transaction.set(processedPaymentRef, { paymentId, type: 'ai_token_purchase', processedAt: FieldValue.serverTimestamp() });

        transaction.set(cRef, {
          ai_token_balance: FieldValue.increment(Number(tokenAmount)),
          updated_at: FieldValue.serverTimestamp(),
        }, { merge: true });

        const coinLogRef = cRef.collection('CoinTransactions').doc();
        transaction.set(coinLogRef, {
          type: 'PURCHASE',
          amount: Number(tokenAmount),
          price: Number(amount),
          payment_id: paymentId,
          created_by: uid,
          created_at: FieldValue.serverTimestamp(),
        });
      });

      return NextResponse.json({ message: 'AI token purchase processed successfully' }, { status: 200 });
    }

    const { company_code, planType, uid, selectedPlan, billingCycle } = pendingData as any;

    let newPlanType = planType || 'BASIC';
    if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
    if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
    if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

    const now = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 1);

    const isRenewal = pendingData?.isRenewal;
    const billingKey = pendingData?.billingKey;
    const nextPaymentId = isRenewal ? `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_renew` : undefined;

    // 4. Firestore 상태 업데이트 (트랜잭션)
    await getAdminDb().runTransaction(async (transaction) => {
      const cRef = getAdminDb().collection('Companies').doc(company_code);
      const uRef = getAdminDb().collection('Users').doc(uid);
      const paymentRef = getAdminDb().collection('payments').doc(paymentId);
      
      // 멱등성 검증 (Idempotency Check): processedPayments 서브컬렉션 활용
      const processedPaymentRef = cRef.collection('processedPayments').doc(paymentId);
      const processedDoc = await transaction.get(processedPaymentRef);
      if (processedDoc.exists) {
        throw new Error('Already processed');
      }

      if (!isRenewal) {
        const pRef = getAdminDb().collection('PendingPayments').doc(paymentId);
        const pDoc = await transaction.get(pRef);
        if (pDoc.data()?.status === 'SUCCESS') {
          throw new Error('Already processed');
        }
        transaction.update(pRef, { status: 'SUCCESS', verifiedAt: now, verifiedBy: 'webhook' });
      }

      // 처리된 결제 ID 기록 (멱등성 보장)
      transaction.set(processedPaymentRef, {
        paymentId: paymentId,
        processedAt: now,
        amount: amountPaid
      });

      const companyUpdateData: any = { 
        maxStaff: selectedPlan,
        planType: newPlanType,
        subscriptionStatus: "ACTIVE",
        subscription_end_date: endDate,
        billingCycle: 'MONTHLY',
        auto_renew: true,
        updated_at: now
      };

      if (nextPaymentId) {
        companyUpdateData.next_payment_id = nextPaymentId;
      }

      // Companies 요금제 업데이트
      transaction.update(cRef, companyUpdateData);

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
        order_id: paymentId,
        user_id: uid,
        company_code: company_code,
        amount: amountPaid,
        plan_type: newPlanType,
        billing_cycle: 'MONTHLY',
        status: "success",
        provider: "portone_v2_webhook",
        is_renewal: isRenewal || false,
        portone_data: paymentData,
        created_at: now
      });
    });

    // 5. 다음 달 예약 결제 스케줄링 (자동 갱신일 경우)
    if (isRenewal && billingKey && nextPaymentId) {
      try {
        await fetch(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
          method: 'POST',
          headers: {
            'Authorization': `PortOne ${portoneSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            payment: {
              billingKey: billingKey,
              orderName: `코빌원 ${planType} 월간 정기구독 (자동연장)`,
              amount: { total: amountPaid },
              currency: 'KRW',
              customer: { id: uid }
            },
            timeToPay: endDate.toISOString() // 다음 만료일로 예약
          })
        });
      } catch (err) {
        console.error('Failed to schedule next payment in webhook:', err);
      }
    }

    return NextResponse.json({ message: 'Webhook processed successfully' }, { status: 200 });

  } catch (error: any) {
    console.error('Webhook Processing Exception:', error);
    if (error.message === 'Already processed') {
       return NextResponse.json({ message: 'Already processed payment' }, { status: 200 });
    }
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
