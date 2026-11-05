export interface TaxCalculationResult {
  supply: number;
  vat: number;
  total: number;
}

/**
 * 구독료 부가세 및 공급가액 계산 (SPEC §2 및 TI-3 절사 규칙 일치)
 * 기본: supply = Math.round(total / 1.1), vat = total - supply
 * 환불(음수) 시 절댓값 기준 계산 후 부호 복원
 */
export function calculateSubscriptionTax(
  total_amount: number,
  mode: 'round' | 'floor' = 'round'
): TaxCalculationResult {
  if (!Number.isFinite(total_amount)) {
    throw new Error('INVALID_TOTAL_AMOUNT: Amount must be a finite number');
  }

  const sign = total_amount < 0 ? -1 : 1;
  const abs_total = Math.abs(Math.trunc(total_amount));

  if (abs_total === 0) {
    return { supply: 0, vat: 0, total: 0 };
  }

  let abs_supply: number;
  if (mode === 'floor') {
    // 고객앱 calculateLineAmount (vat_included) 호환 내림 방식: Math.floor((total * 10) / 11)
    abs_supply = Math.floor((abs_total * 10) / 11);
  } else {
    // SPEC §2 및 기본 권장: Math.round(total / 1.1)
    abs_supply = Math.round(abs_total / 1.1);
  }

  const abs_vat = abs_total - abs_supply;

  return {
    supply: sign * abs_supply,
    vat: sign * abs_vat,
    total: sign * abs_total,
  };
}

/**
 * 100% 멱등성 보장을 위한 결제 건별 결정적 Firestore 문서 ID
 * NORMAL: {payment_id}
 * MODIFY (환불 수정): {payment_id}_refund
 */
export function getSubscriptionInvoiceDocId(
  payment_id: string,
  issue_type: 'NORMAL' | 'MODIFY' = 'NORMAL',
  seq?: number
): string {
  const clean_payment_id = String(payment_id).trim();
  if (!clean_payment_id) {
    throw new Error('INVALID_PAYMENT_ID: payment_id is required');
  }

  if (issue_type === 'MODIFY') {
    return seq && seq > 1 ? `${clean_payment_id}_refund_${seq}` : `${clean_payment_id}_refund`;
  }
  return clean_payment_id;
}

/**
 * 팝빌 관리번호(mgtKey) 결정적 생성 (최대 24자, 영문/숫자/-/_ 만 허용)
 * 재시도 시에도 관리번호가 변하지 않도록 payment_id 와 issue_type 으로만 결정한다.
 */
export function getSubscriptionMgtKey(
  payment_id: string,
  _attemptOrIssueType?: number | 'NORMAL' | 'MODIFY',
  issue_type: 'NORMAL' | 'MODIFY' = 'NORMAL',
  seq?: number
): string {
  const actualIssueType = typeof _attemptOrIssueType === 'string'
    ? _attemptOrIssueType
    : issue_type;
  const clean_payment_id = String(payment_id)
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(-16);
  const prefix = actualIssueType === 'MODIFY' ? 'MOD' : 'SUB';
  const seqSuffix = actualIssueType === 'MODIFY' && seq && seq > 1 ? `-${seq}` : '';
  const raw = `${prefix}-${clean_payment_id}${seqSuffix}`;
  return raw.slice(0, 24);
}

/**
 * 한국 표준시(KST, UTC+9) 기준 YYYYMMDD 날짜 문자열 반환
 */
export function getKstDateString(date: Date = new Date()): string {
  const kstTime = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const y = kstTime.getUTCFullYear();
  const m = String(kstTime.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kstTime.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * 결제 건이 환불 또는 취소 상태인지 확인하는 순수 함수
 */
export function isPaymentRefundedOrCancelled(pData: Record<string, any> | undefined | null): boolean {
  if (!pData) return false;
  const status = String(pData.status || '').toLowerCase().trim();
  if (['refunded', 'cancelled', 'canceled', 'refund_pending'].includes(status)) {
    return true;
  }
  if (pData.refund_state && pData.refund_state !== 'NONE') {
    return true;
  }
  if (pData.refunded_at || pData.cancelled_at || pData.canceled_at) {
    return true;
  }
  return false;
}
