import { toKstDateString } from '@/lib/kst';

/**
 * 기준 시각(nowMs, Date, 또는 KST YYYY-MM-DD 문자열)을 KST 'YYYY-MM-DD'로 변환
 */
export function getKstDateString(ref: number | string | Date): string {
  if (typeof ref === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(ref)) {
      return ref;
    }
    return toKstDateString(new Date(ref));
  }
  if (typeof ref === 'number') {
    return toKstDateString(new Date(ref));
  }
  return toKstDateString(ref);
}

/**
 * 소비기한 유효 여부 판정 (D11)
 * expiration_date < 오늘(KST) 이면 만료(지남). 당일은 유효.
 * expiration_date 가 없거나 빈 문자열인 경우 false 반환
 */
export function isLotExpired(
  expirationDate: string | null | undefined,
  ref: number | string | Date
): boolean {
  if (!expirationDate || expirationDate.trim() === '') return false;
  const kstToday = getKstDateString(ref);
  return expirationDate < kstToday;
}

export function isLotExpiryValid(
  expirationDate: string | null | undefined,
  ref: number | string | Date
): boolean {
  return !isLotExpired(expirationDate, ref);
}

/**
 * 식품 LOT 소비기한 검사
 * 소비기한이 없거나 지난 경우 true (식품은 기한 없음도 만료 취급)
 */
export function isFoodLotExpiredOrNoExpiry(
  expirationDate: string | null | undefined,
  ref: number | string | Date
): boolean {
  if (!expirationDate || expirationDate.trim() === '') return true;
  return isLotExpired(expirationDate, ref);
}
