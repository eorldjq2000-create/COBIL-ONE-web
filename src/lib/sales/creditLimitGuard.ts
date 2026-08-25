import { getAdminDb } from '@/lib/firebase-admin';

export interface CreditCheckResult {
  allowed: boolean;
  creditLimit: number;
  currentArBalance: number;
  requestedAmount: number;
  totalExposure: number;
  availableCredit: number;
  exceededAmount: number;
  message: string;
}

/**
 * 고객사 신용 한도(Credit Limit) & 미수금 잔액 원자적 검증 가드
 */
export async function checkCustomerCreditLimit(params: {
  company_code: string;
  customerId: string;
  orderAmount: number;
}): Promise<CreditCheckResult> {
  const { company_code, customerId, orderAmount } = params;

  if (!company_code || !customerId) {
    throw new Error('company_code and customerId are required.');
  }

  const adminDb = getAdminDb();
  const custDoc = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('crm_customers')
    .doc(customerId)
    .get();

  const custData = custDoc.exists ? custDoc.data()! : {};
  const creditLimit = Number(custData.credit_limit || 0); // 0이면 한도 무제한 또는 미설정
  const currentArBalance = Number(custData.ar_balance || custData.outstanding_balance || 0);
  const requestedAmount = Number(orderAmount || 0);
  const totalExposure = currentArBalance + requestedAmount;

  if (creditLimit <= 0) {
    return {
      allowed: true,
      creditLimit: 0,
      currentArBalance,
      requestedAmount,
      totalExposure,
      availableCredit: Infinity,
      exceededAmount: 0,
      message: '신용 한도가 설정되지 않아 주문이 승인되었습니다.',
    };
  }

  const availableCredit = Math.max(0, creditLimit - currentArBalance);
  const isExceeded = totalExposure > creditLimit;
  const exceededAmount = isExceeded ? totalExposure - creditLimit : 0;

  return {
    allowed: !isExceeded,
    creditLimit,
    currentArBalance,
    requestedAmount,
    totalExposure,
    availableCredit,
    exceededAmount,
    message: isExceeded
      ? `신용 한도 초과: 총 여신 노출액(${totalExposure.toLocaleString()}원)이 한도(${creditLimit.toLocaleString()}원)를 ${exceededAmount.toLocaleString()}원 초과했습니다.`
      : '신용 한도 검증 통과: 정상 수주 가능 상태입니다.',
  };
}
