export interface ValidatePaymentOptions {
  expectedStoreId?: string;
  uid?: string;
  company_code?: string;
  now?: Date;
  requireUid?: boolean;
  requireCustomerId?: boolean;
  isWebhook?: boolean;
}

export interface PaymentValidationResult {
  valid: boolean;
  error?: string;
  code?: string;
  refundRequired?: boolean;
  status?: number;
  message?: string;
}

export function validateSubscriptionPayment(
  pendingData: Record<string, unknown> | null | undefined,
  paymentData: Record<string, unknown> | null | undefined,
  options: ValidatePaymentOptions = {}
): PaymentValidationResult {
  if (!pendingData) {
    return {
      valid: false, error: 'PENDING_NOT_FOUND', status: 404,
      message: '해당 결제 요청 정보를 찾을 수 없습니다.',
    };
  }

  // 1. 소유권 검증 (REVIEW #10, #4, 3차 3번)
  if (options.company_code && pendingData.company_code && options.company_code !== pendingData.company_code) {
    return { valid: false, error: 'FORBIDDEN_COMPANY', status: 403, message: '이 결제 건에 대한 권한이 없습니다.' };
  }

  if (options.uid && pendingData.uid && options.uid !== pendingData.uid) {
    return { valid: false, error: 'FORBIDDEN_USER', status: 403, message: '이 결제 건에 대한 권한이 없습니다.' };
  }

  const custObj = paymentData?.customer as { id?: string } | undefined;
  if (options.requireCustomerId || options.isWebhook) {
    if (!custObj?.id || custObj.id !== pendingData.uid) {
      return { valid: false, error: 'FORBIDDEN_USER', status: 403, message: '결제 고객 정보가 일치하지 않습니다.' };
    }
  } else if (custObj?.id && pendingData.uid && custObj.id !== pendingData.uid) {
    return { valid: false, error: 'FORBIDDEN_USER', status: 403, message: '결제 고객 정보가 일치하지 않습니다.' };
  }

  // 2. 타입 검증 (누락 시 거부, 토큰 분기)
  if (!pendingData.type || pendingData.type !== 'subscription') {
    return {
      valid: false, error: 'INVALID_PAYMENT_TYPE', status: 400,
      message: pendingData.type === 'ai_token_purchase'
        ? '토큰 구매 결제는 이 경로로 확정할 수 없습니다.'
        : '구독 결제만 처리할 수 있습니다.',
    };
  }

  // 3. 멱등 검증 (SUCCESS 및 *_REQUIRED 상태는 조기 반환)
  if (pendingData.status === 'SUCCESS' || (typeof pendingData.status === 'string' && pendingData.status.endsWith('_REQUIRED'))) {
    return { valid: false, error: 'ALREADY_PROCESSED', status: 200, message: '이미 처리된 결제입니다.' };
  }

  // 4. 만료 필드 누락 검증 (5차 4번: PAID 이면 LEGACY_PENDING_REVIEW_REQUIRED)
  if (!pendingData.expires_at) {
    const isPaid = paymentData?.status === 'PAID';
    return {
      valid: false,
      error: 'INVALID_PENDING_DATA',
      code: isPaid ? 'LEGACY_PENDING_REVIEW_REQUIRED' : 'INVALID_PENDING_DATA',
      status: 400,
      message: '만료 정보가 누락되었습니다.',
    };
  }

  // 5. 출처 검증
  if (pendingData.amount_source !== 'server') {
    return { valid: false, error: 'INVALID_AMOUNT_SOURCE', status: 400, message: '결제 정보가 올바르지 않습니다.' };
  }

  // 6. PortOne 상태
  if (!paymentData || paymentData.status !== 'PAID') {
    return { valid: false, error: 'NOT_PAID', status: 400, message: '결제가 완료되지 않았습니다.' };
  }

  // 7. 통화 (기본값 주입 금지)
  if (paymentData.currency !== 'KRW') {
    return { valid: false, error: 'INVALID_CURRENCY', status: 400, message: '결제 통화가 올바르지 않습니다.' };
  }

  // 8. StoreId
  const expectedStore = options.expectedStoreId ?? process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
  if (expectedStore && paymentData.storeId && paymentData.storeId !== expectedStore) {
    return { valid: false, error: 'INVALID_STORE_ID', status: 400, message: '결제 정보가 올바르지 않습니다.' };
  }

  // 9. 금액
  const amountObj = paymentData.amount as { total?: unknown } | undefined;
  const amountPaid = typeof amountObj?.total === 'number' ? amountObj.total : paymentData.amount;
  if (typeof amountPaid !== 'number' || pendingData.amount !== amountPaid) {
    return { valid: false, error: 'AMOUNT_MISMATCH', status: 400, message: '결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.' };
  }

  // 10. 필수 필드
  const requireUid = options.requireUid ?? true;
  if (!pendingData.company_code || (requireUid && !pendingData.uid)) {
    return { valid: false, error: 'INVALID_PENDING_DATA', status: 400, message: '결제 정보가 올바르지 않습니다.' };
  }

  // 11. 만료 검증 (paymentData.paidAt 기준, PAID 인데 만료면 EXPIRED_PAID_REFUND_REQUIRED 기록용 플래그 설정)
  const rawExp = pendingData.expires_at as { toMillis?: () => number; getTime?: () => number };
  let expMs = 0;
  if (typeof rawExp?.toMillis === 'function') {
    expMs = rawExp.toMillis();
  } else if (typeof rawExp?.getTime === 'function') {
    expMs = rawExp.getTime();
  } else {
    expMs = new Date(pendingData.expires_at as string | number).getTime();
  }

  const paidAtVal = paymentData.paidAt ? new Date(paymentData.paidAt as string | number).getTime() : (options.now ?? new Date()).getTime();
  if (Number.isFinite(expMs) && paidAtVal > expMs) {
    const isPaid = paymentData.status === 'PAID';
    return {
      valid: false,
      error: 'PAYMENT_EXPIRED',
      code: isPaid ? 'EXPIRED_PAID_REFUND_REQUIRED' : 'PAYMENT_EXPIRED',
      refundRequired: isPaid,
      status: 400,
      message: '만료된 결제 요청입니다. 결제는 완료됐으나 개통할 수 없어 환불 예정입니다 — 고객센터 안내',
    };
  }

  return { valid: true };
}
