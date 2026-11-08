import { v2Fetch, v2List } from '@/lib/v2/client';

export interface PaymentAttempt {
  idempotencyKey: string;
  paymentId?: string;
  planVersionId?: string;
  quoteTotal?: string;
  createdAt: number;
}

export interface PaymentVerificationResult {
  verified: boolean;
  status: 'PAID' | 'PENDING' | 'UNCONFIRMED' | 'FAILED';
  rights?: any;
  payment?: any;
  message?: string;
}

const STORAGE_KEY = 'cobil_payment_attempt_v2';

export function savePaymentAttempt(attempt: PaymentAttempt): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attempt));
  } catch {
    // sessionStorage 접근 제한 환경 대비
  }
}

export function getPaymentAttempt(): PaymentAttempt | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearPaymentAttempt(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function verifyPaymentResult(
  paymentId: string | null | undefined
): Promise<PaymentVerificationResult> {
  const trimmedId = paymentId?.trim();
  if (!trimmedId) {
    return {
      verified: false,
      status: 'UNCONFIRMED',
      message: '결제 식별자가 제공되지 않았습니다.',
    };
  }

  try {
    // 1. 서버 권리 원장 조회
    const rights = await v2Fetch<any>('/api/v2/billing/rights').catch(() => null);

    // 2. 서버 결제 목록 조회 (listColumns: provider_payment_id, status 등)
    const paymentsResult = await v2List<any>('payments', { limit: 20 }).catch(() => null);
    const matchingPayment = paymentsResult?.rows?.find(
      (p) => p.provider_payment_id === trimmedId || p.id === trimmedId
    );

    if (matchingPayment) {
      if (matchingPayment.status === 'PAID') {
        return { verified: true, status: 'PAID', rights, payment: matchingPayment };
      }
      if (matchingPayment.status === 'PENDING') {
        return {
          verified: false,
          status: 'PENDING',
          payment: matchingPayment,
          message: '결제 진행 중입니다. 잠시 후 새로고침해 주세요.',
        };
      }
      return {
        verified: false,
        status: 'FAILED',
        payment: matchingPayment,
        message: '결제 처리가 실패했습니다.',
      };
    }

    // 결제 행이 아직 없더라도 이미 rights에 활성 구독이 반영된 경우
    if (rights?.subscription && rights?.subscription?.status === 'ACTIVE') {
      return { verified: true, status: 'PAID', rights };
    }

    return {
      verified: false,
      status: 'UNCONFIRMED',
      message: '결제 결과를 확인할 수 없습니다. 서버 원장에 등록되지 않았거나 지연되고 있습니다.',
    };
  } catch {
    return {
      verified: false,
      status: 'UNCONFIRMED',
      message: '결제 결과 확인 중 네트워크 오류가 발생했습니다.',
    };
  }
}
