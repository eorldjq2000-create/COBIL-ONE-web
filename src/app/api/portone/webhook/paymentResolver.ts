import { getAdminDb } from '@/lib/firebase-admin';
import { validateSubscriptionPayment } from '@/lib/billing/paymentValidation';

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
    const customerId = paymentData?.customer?.id || null;
    let company_code_found: string | null = null;
    if (customerId) {
      try {
        const userSnap = await getAdminDb().collection('Users').doc(customerId).get();
        company_code_found = userSnap.exists ? userSnap.data()?.company_code || null : null;
      } catch {
        // 무시
      }
    }

    try {
      await pendingRef.create({
        status: 'UNMATCHED_PAID_REVIEW_REQUIRED',
        company_code: company_code_found,
        uid: customerId,
        amount: amountPaid,
        portone_status: paymentData?.status || null,
        created_at: new Date(),
      });
    } catch {
      // 이미 문서가 존재하면 무시하고 200 반환
    }

    return {
      earlyResponse: {
        message: 'Pending payment not found. UNMATCHED_PAID_REVIEW_REQUIRED recorded.',
        status: 200,
      },
    };
  }

  const pendingData = pendingSnap.data() as Record<string, unknown>;

  // AI 토큰 구매 웹훅 분기
  if (pendingData?.type === 'ai_token_purchase') {
    if (pendingData.status === 'SUCCESS') {
      return { earlyResponse: { message: 'Already processed payment', status: 200 } };
    }
    if (pendingData.amount_source !== 'server') {
      return { errorResponse: { error: 'Invalid pending payment', status: 400 } };
    }
    if (pendingData.amount !== amountPaid) {
      console.error(`Token webhook amount mismatch: expected ${pendingData.amount}, got ${amountPaid}`);
      return { errorResponse: { error: 'Amount mismatch', status: 400 } };
    }
    return { pendingData };
  }

  if (pendingData.status === 'SUCCESS') {
    return { earlyResponse: { message: 'Already processed payment', status: 200 } };
  }
  if (typeof pendingData.status === 'string' && pendingData.status.endsWith('_REQUIRED')) {
    return { earlyResponse: { message: `Already recorded ${pendingData.status}`, status: 200 } };
  }

  if (pendingData.status === 'FAILED' && paymentData?.status === 'PAID') {
    await pendingRef.update({
      status: 'PAID_AFTER_FAILED_REFUND_REQUIRED',
      error: 'PAID_AFTER_FAILED',
      portone_status: 'PAID',
      updated_at: new Date(),
    });
    return {
      earlyResponse: {
        message: 'Payment arrived as PAID after being marked FAILED. Recorded PAID_AFTER_FAILED_REFUND_REQUIRED.',
        status: 200,
      },
    };
  }

  if (!pendingData.expires_at) {
    if (paymentData?.status === 'PAID') {
      await pendingRef.update({
        status: 'LEGACY_PENDING_REVIEW_REQUIRED',
        error: 'LEGACY_PENDING_NO_EXPIRES_AT',
        updated_at: new Date(),
      });
      return { earlyResponse: { message: 'Legacy pending payment without expires_at. Review required recorded.', status: 200 } };
    }
    return { errorResponse: { error: 'Invalid pending payment (no expires_at)', status: 400 } };
  }

  const validation = validateSubscriptionPayment(pendingData, paymentData, {
    isWebhook: true,
    requireCustomerId: true,
  });
  if (!validation.valid) {
    if (validation.error === 'ALREADY_PROCESSED') {
      return { earlyResponse: { message: 'Already processed payment', status: 200 } };
    }
    if (validation.code === 'EXPIRED_PAID_REFUND_REQUIRED') {
      await pendingRef.update({
        status: 'EXPIRED_PAID_REFUND_REQUIRED',
        error: 'PAYMENT_EXPIRED',
        updated_at: new Date(),
      });
      return { errorResponse: { error: 'Expired pending payment', status: 400 } };
    }
    if (validation.error === 'AMOUNT_MISMATCH') {
      console.error(`Amount mismatch in webhook: expected ${pendingData.amount}, got ${amountPaid}`);
      return { errorResponse: { error: 'Amount mismatch', status: 400 } };
    }
    if (validation.error === 'PAYMENT_EXPIRED') {
      return { errorResponse: { error: 'Expired pending payment', status: 400 } };
    }
    return { errorResponse: { error: 'Invalid pending payment', status: validation.status || 400 } };
  }

  return { pendingData };
}
