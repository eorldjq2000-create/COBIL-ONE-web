import { checkRateLimit } from '@/lib/rateLimit';

export interface CouponErrorResponse {
  error?: string;
  message?: string;
  status?: number;
}

/**
 * 쿠폰 코드 존재 여부 열거 공격 방지:
 * NOT_FOUND, EXPIRED, INACTIVE, NOT_STARTED, INVALID 를 단일 COUPON_INVALID 로 정규화
 */
export function normalizeCouponError(res: CouponErrorResponse): { error: string; message: string; status: number } {
  const isEnumerationRisk =
    res.error === 'COUPON_NOT_FOUND' ||
    res.error === 'COUPON_EXPIRED' ||
    res.error === 'COUPON_INACTIVE' ||
    res.error === 'COUPON_NOT_STARTED' ||
    res.error === 'COUPON_INVALID';

  const error = isEnumerationRisk ? 'COUPON_INVALID' : (res.error || 'COUPON_INVALID');
  const message = isEnumerationRisk
    ? '유효하지 않거나 만료된 쿠폰입니다.'
    : (res.message || '유효하지 않은 쿠폰입니다.');

  return {
    error,
    message,
    status: res.status || 400,
  };
}

/** 쿠폰 조회/적용 공용 레이트리밋 (분당 10회) */
export async function checkCouponRateLimit(uid: string) {
  return checkRateLimit(`portone_coupon_limit_${uid}`, 10, 60);
}
