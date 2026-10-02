import { getAdminDb } from '@/lib/firebase-admin';
import { computeClientExposure, type ClientExposureLedgerEntry } from './clientExposure';

export interface CreditCheckResult {
  allowed: boolean;
  creditLimit: number;
  currentArBalance: number;
  requestedAmount: number;
  totalExposure: number;
  availableCredit: number | null;
  exceededAmount: number;
  message: string;
}

/**
 * 거래처(Clients) 신용 한도(credit_limit) 및 원장(clientReceivables) 기준 미수금 잔액 검증
 */
export async function checkCustomerCreditLimit(params: {
  company_code: string;
  customerId?: string;
  clientId?: string;
  orderAmount: number;
}): Promise<CreditCheckResult> {
  const { company_code, orderAmount } = params;
  const targetId = params.clientId || params.customerId;

  if (!company_code || !targetId) {
    throw new Error('company_code and customerId are required.');
  }

  const adminDb = getAdminDb();
  const clientDoc = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('Clients')
    .doc(targetId)
    .get();

  const clientData = clientDoc.exists
    ? (clientDoc.data() as { credit_limit?: number; ar_balance?: number; outstanding_balance?: number })
    : null;
  const creditLimit = Number(clientData?.credit_limit || 0);

  let currentArBalance = 0;
  const receivablesColl = adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('clientReceivables');

  if (typeof receivablesColl?.where === 'function') {
    const receivablesSnap = await receivablesColl.where('client_id', '==', targetId).get();
    const entries: ClientExposureLedgerEntry[] = receivablesSnap?.docs
      ? receivablesSnap.docs.map((d: { data: () => unknown }) => d.data() as ClientExposureLedgerEntry)
      : [];
    currentArBalance =
      entries.length > 0
        ? computeClientExposure(entries)
        : Number(clientData?.ar_balance || clientData?.outstanding_balance || 0);
  } else {
    currentArBalance = Number(clientData?.ar_balance || clientData?.outstanding_balance || 0);
  }

  const requestedAmount = Number(orderAmount || 0);
  const totalExposure = currentArBalance + requestedAmount;

  if (creditLimit <= 0) {
    return {
      allowed: true,
      creditLimit: 0,
      currentArBalance,
      requestedAmount,
      totalExposure,
      availableCredit: null,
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
