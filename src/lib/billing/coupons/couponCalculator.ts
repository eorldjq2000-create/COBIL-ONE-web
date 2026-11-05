import { Coupon, CouponCalculationInput, DiscountCalculationResult } from './types';

function parseTimestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().getTime();
  }
  if (val instanceof Date) return val.getTime();
  return new Date(String(val)).getTime();
}

export function validateCoupon(
  coupon: Coupon | null | undefined,
  input: Omit<CouponCalculationInput, 'coupon'>
): { valid: boolean; errorCode?: string; errorMessage?: string } {
  if (!coupon) {
    return { valid: false, errorCode: 'COUPON_NOT_FOUND', errorMessage: '쿠폰 정보를 찾을 수 없습니다.' };
  }

  if (!coupon.active) {
    return { valid: false, errorCode: 'COUPON_INACTIVE', errorMessage: '비활성화된 쿠폰입니다.' };
  }

  const nowMs = (input.now ?? new Date()).getTime();
  const startMs = parseTimestampToMs(coupon.starts_at);
  const endMs = parseTimestampToMs(coupon.ends_at);

  if (startMs && nowMs < startMs) {
    return { valid: false, errorCode: 'COUPON_NOT_STARTED', errorMessage: '아직 사용할 수 없는 쿠폰입니다.' };
  }

  if (endMs && nowMs > endMs) {
    return { valid: false, errorCode: 'COUPON_EXPIRED', errorMessage: '유효기간이 만료된 쿠폰입니다.' };
  }

  const maxRedemptions = typeof coupon.max_redemptions === 'number' ? coupon.max_redemptions : 0;
  const currentCount = typeof coupon.redemption_count === 'number' ? coupon.redemption_count : 0;
  if (maxRedemptions > 0 && currentCount >= maxRedemptions) {
    return { valid: false, errorCode: 'COUPON_MAX_REDEMPTIONS_REACHED', errorMessage: '쿠폰 총 발급 수량이 소진되었습니다.' };
  }

  const perCompanyLimit = typeof coupon.per_company_limit === 'number' ? coupon.per_company_limit : 1;
  const companyRedemptions = input.companyRedemptionCount ?? 0;
  if (companyRedemptions >= perCompanyLimit) {
    return { valid: false, errorCode: 'COUPON_COMPANY_LIMIT_REACHED', errorMessage: '회사당 사용 한도를 초과했습니다.' };
  }

  if (coupon.applies === 'FIRST' && input.isFirstPayment === false) {
    return { valid: false, errorCode: 'COUPON_FIRST_PAYMENT_ONLY', errorMessage: '첫 결제 시에만 사용 가능한 쿠폰입니다.' };
  }

  if (coupon.modules && coupon.modules.length > 0 && input.selectedModules) {
    const hasEligibleModule = coupon.modules.some((m) => Boolean(input.selectedModules?.[m]));
    if (!hasEligibleModule) {
      return { valid: false, errorCode: 'COUPON_MODULE_NOT_ELIGIBLE', errorMessage: '적용 가능한 모듈이 선택되지 않았습니다.' };
    }
  }

  return { valid: true };
}

export function calculateCouponDiscount(input: CouponCalculationInput): DiscountCalculationResult {
  const { coupon, baseAmount, selectedModules, modulePrices } = input;
  const validation = validateCoupon(coupon, input);

  if (!validation.valid) {
    return {
      valid: false,
      errorCode: validation.errorCode,
      errorMessage: validation.errorMessage,
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  let eligibleAmount = baseAmount;
  if (coupon.modules && coupon.modules.length > 0 && modulePrices && selectedModules) {
    const activeMods = input.activeModules || {};
    const hasActiveMods = Object.keys(activeMods).length > 0;

    let selectedMonthlySum = 0;
    let newlyAddedMonthlySum = 0;
    for (const [modId, isSel] of Object.entries(selectedModules)) {
      if (isSel && typeof modulePrices[modId] === 'number') {
        selectedMonthlySum += modulePrices[modId];
        if (hasActiveMods && activeMods[modId]?.status !== 'ACTIVE') {
          newlyAddedMonthlySum += modulePrices[modId];
        }
      }
    }

    const isMidtermWithActive = hasActiveMods && newlyAddedMonthlySum > 0 && baseAmount < selectedMonthlySum;
    const effectiveBilledSum = isMidtermWithActive ? newlyAddedMonthlySum : selectedMonthlySum;
    const prorationRatio = effectiveBilledSum > 0 && baseAmount < effectiveBilledSum
      ? Math.max(0, Math.min(1, baseAmount / effectiveBilledSum))
      : (isMidtermWithActive && effectiveBilledSum > 0 ? Math.min(1, baseAmount / effectiveBilledSum) : 1);

    let moduleSum = 0;
    for (const modId of coupon.modules) {
      if (selectedModules[modId] && typeof modulePrices[modId] === 'number') {
        if (isMidtermWithActive && activeMods[modId]?.status === 'ACTIVE') {
          // 이번 청구에 기보유 모듈 차액 없음
          continue;
        }
        moduleSum += modulePrices[modId] * prorationRatio;
      }
    }
    eligibleAmount = Math.min(baseAmount, moduleSum);
  }

  let rawDiscount = 0;
  if (coupon.type === 'PERCENT') {
    const pct = Math.max(0, Math.min(100, coupon.value));
    rawDiscount = (eligibleAmount * pct) / 100;
  } else if (coupon.type === 'AMOUNT') {
    rawDiscount = Math.min(eligibleAmount, Math.max(0, coupon.value));
  }

  // KRW 원 단위 절사 (floor)
  const discountAmount = Math.floor(rawDiscount);
  const finalAmount = baseAmount - discountAmount;

  if (finalAmount <= 0) {
    return {
      valid: false,
      errorCode: 'FINAL_AMOUNT_ZERO_OR_LESS',
      errorMessage: '할인 후 결제 금액은 0원 초과여야 합니다.',
      discountAmount: 0,
      finalAmount: baseAmount,
    };
  }

  return {
    valid: true,
    discountAmount,
    finalAmount,
  };
}
