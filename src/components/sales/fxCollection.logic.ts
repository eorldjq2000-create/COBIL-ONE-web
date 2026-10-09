export const FX_CURRENCIES = ['USD', 'EUR', 'JPY', 'CNY', 'GBP'] as const;
export type FxCurrency = typeof FX_CURRENCIES[number];

export interface FxCollectionFormInput {
  is_fx?: boolean;
  currency?: string;
  foreign_amount?: number | string;
  booking_rate?: number | string;
  settlement_rate?: number | string;
  [key: string]: any;
}

export interface FxPayloadFields {
  foreign_amount: number;
  booking_rate: number;
  settlement_rate: number;
  currency: string;
}

/**
 * 외화 수금의 원화 금액 계산
 * - 둘 중 하나라도 양수가 아니면 null
 * - JPY 면 foreignAmount * settlementRate / 100
 * - 그 외 foreignAmount * settlementRate
 * - 결과 Math.round
 */
export function computeKrwAmount(
  currency: string,
  foreignAmount: number,
  settlementRate: number
): number | null {
  if (
    typeof foreignAmount !== 'number' ||
    typeof settlementRate !== 'number' ||
    !Number.isFinite(foreignAmount) ||
    !Number.isFinite(settlementRate) ||
    foreignAmount <= 0 ||
    settlementRate <= 0
  ) {
    return null;
  }

  const raw = currency === 'JPY'
    ? (foreignAmount * settlementRate) / 100
    : foreignAmount * settlementRate;

  return Math.round(raw);
}

/**
 * 외화 수금 API 페이로드 필드 구성
 * - 외화 모드가 아니면 null
 * - 세 숫자 중 하나라도 양수가 아니면 throw(한국어 메시지)
 */
export function buildFxPayloadFields(form: FxCollectionFormInput | null | undefined): FxPayloadFields | null {
  if (!form || !form.is_fx) {
    return null;
  }

  const rawFa = form.foreign_amount;
  const rawBr = form.booking_rate;
  const rawSr = form.settlement_rate;

  if (rawFa === '' || rawFa === undefined || rawFa === null) {
    throw new Error('외화 금액을 입력해주세요.');
  }
  const fa = Number(rawFa);
  if (!Number.isFinite(fa) || fa <= 0) {
    throw new Error('외화 금액은 0보다 큰 숫자여야 합니다.');
  }

  if (rawBr === '' || rawBr === undefined || rawBr === null) {
    throw new Error('발생 환율을 입력해주세요.');
  }
  const br = Number(rawBr);
  if (!Number.isFinite(br) || br <= 0) {
    throw new Error('발생 환율은 0보다 큰 숫자여야 합니다.');
  }

  if (rawSr === '' || rawSr === undefined || rawSr === null) {
    throw new Error('정산 환율을 입력해주세요.');
  }
  const sr = Number(rawSr);
  if (!Number.isFinite(sr) || sr <= 0) {
    throw new Error('정산 환율은 0보다 큰 숫자여야 합니다.');
  }

  return {
    foreign_amount: fa,
    booking_rate: br,
    settlement_rate: sr,
    currency: form.currency || 'USD',
  };
}
