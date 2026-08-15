import { Firestore } from 'firebase-admin/firestore';

export interface ExecuteSubscribeTransactionParams {
  db: Firestore;
  orderId: string;
  company_code: string;
  uid: string;
  paymentId: string;
  nextPaymentId: string;
  amount: number;
  selectedPlan: any;
  newPlanType: string;
  billingKey: string;
  now: Date;
  endDate: Date;
  actualPayment: any;
}

export async function executeSubscribeTransaction({
  db,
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
}: ExecuteSubscribeTransactionParams): Promise<void> {
  await db.runTransaction(async (transaction) => {
    const pRef = db.collection('PendingPayments').doc(orderId);
    const cRef = db.collection('Companies').doc(company_code);
    const uRef = db.collection('Users').doc(uid);
    const paymentRef = db.collection('payments').doc(paymentId);
    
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
}
