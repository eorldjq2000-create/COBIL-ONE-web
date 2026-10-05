export interface PriceTier {
  grade: 'VIP' | 'GOLD' | 'SILVER' | 'BRONZE' | 'STANDARD';
  discountRate: number; // 예: 0.15 = 15% 할인
}

export const DEFAULT_PRICE_TIERS: Record<string, number> = {
  VIP: 0.20,      // 20% 특별 할인
  GOLD: 0.15,     // 15% 할인
  SILVER: 0.10,   // 10% 할인
  BRONZE: 0.05,   // 5% 할인
  STANDARD: 0.0,  // 기본 단가
};

/**
 * 고객 등급 및 수량 기반 맞춤 단가 자동 산출 엔진
 */
export function calculateTieredPrice(params: {
  basePrice: number;
  customerGrade?: string;
  qty?: number;
  customDiscountRate?: number;
}): {
  basePrice: number;
  finalUnitPrice: number;
  discountRate: number;
  totalAmount: number;
  discountAmount: number;
} {
  const { basePrice, customerGrade = 'STANDARD', customDiscountRate } = params;
  // 음수·NaN 수량은 0 으로 — 합계가 음수·NaN 으로 화면·전표에 번지지 않게.
  const rawQty = params.qty ?? 1;
  const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;

  let discountRate = DEFAULT_PRICE_TIERS[customerGrade.toUpperCase()] ?? 0;

  if (typeof customDiscountRate === 'number' && customDiscountRate >= 0 && customDiscountRate <= 1) {
    discountRate = customDiscountRate;
  }

  // 대량 구매 추가 할인 보너스 (100개 이상 2%, 500개 이상 5%)
  if (qty >= 500) {
    discountRate = Math.min(0.40, discountRate + 0.05);
  } else if (qty >= 100) {
    discountRate = Math.min(0.40, discountRate + 0.02);
  }

  const finalUnitPrice = Math.round(basePrice * (1 - discountRate));
  const totalAmount = finalUnitPrice * qty;
  const discountAmount = (basePrice * qty) - totalAmount;

  return {
    basePrice,
    finalUnitPrice,
    discountRate,
    totalAmount,
    discountAmount,
  };
}
