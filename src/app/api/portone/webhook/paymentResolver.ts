import { getAdminDb } from '@/lib/firebase-admin';

export interface PendingPaymentResult {
  pendingData?: any;
  earlyResponse?: { message: string; status: number };
  errorResponse?: { error: string; status: number };
}

export async function resolvePendingPayment(
  paymentId: string,
  paymentData: any,
  amountPaid: number
): Promise<PendingPaymentResult> {
  const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
  const pendingSnap = await pendingRef.get();

  if (!pendingSnap.exists) {
    // PendingPayments에 없다면, 이는 '예약된 정기결제(자동결제)'일 가능성이 높음.
    const customerId = paymentData.customer?.id;

    if (!customerId) {
      return { earlyResponse: { message: 'Pending payment not found and no customerId in payment. Ignore.', status: 200 } };
    }

    // UID로 유저를 찾고, 해당 유저의 회사 코드를 가져옵니다.
    const userRef = getAdminDb().collection('Users').doc(customerId);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      return { earlyResponse: { message: 'Customer not found. Ignore.', status: 200 } };
    }

    const company_code_found = userSnap.data()?.company_code;
    if (!company_code_found) {
      return { earlyResponse: { message: 'Company code not found. Ignore.', status: 200 } };
    }

    const companyRef = getAdminDb().collection('Companies').doc(company_code_found);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) {
      return { earlyResponse: { message: 'Company not found. Ignore.', status: 200 } };
    }

    const companyData = companySnap.data();

    // 만약 정기구독 중이 아니거나 빌링키가 없다면 무시
    if (!companyData?.auto_renew || !companyData?.billingKey) {
      return { earlyResponse: { message: 'Company is not actively subscribed. Ignore.', status: 200 } };
    }

    return {
      pendingData: {
        company_code: company_code_found,
        planType: companyData.planType,
        uid: customerId,
        selectedPlan: companyData.maxStaff,
        billingCycle: 'MONTHLY',
        isRenewal: true, // 자동 연장임을 표시
        billingKey: companyData.billingKey
      }
    };
  }

  const pendingData = pendingSnap.data();

  // 이미 처리된 결제는 Idempotency 보장으로 무시
  if (pendingData?.status === 'SUCCESS') {
    return { earlyResponse: { message: 'Already processed payment', status: 200 } };
  }

  if (pendingData?.amount_source !== 'server') {
    return { errorResponse: { error: 'Invalid pending payment', status: 400 } };
  }

  if (pendingData?.amount !== amountPaid) {
    console.error(`Amount mismatch in webhook: expected ${pendingData?.amount}, got ${amountPaid}`);
    return { errorResponse: { error: 'Amount mismatch', status: 400 } };
  }

  return { pendingData };
}

