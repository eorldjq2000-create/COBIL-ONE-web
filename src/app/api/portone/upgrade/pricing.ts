import { getAdminDb } from '@/lib/firebase-admin';

export interface PricingConfig {
  monthlyBasic?: number;
  monthlyPro?: number;
  monthlyPremium?: number;
  salePercentage?: number;
  [key: string]: any;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  monthlyBasic: 25000,
  monthlyPro: 40000,
  monthlyPremium: 80000,
  salePercentage: 0,
};

function resolvePlanPriceInternal(
  plan: string,
  pricingConfig: PricingConfig = DEFAULT_PRICING_CONFIG,
  strict: boolean
): number {
  let price = 0;
  let matched = false;
  if (plan === 'BASIC' || plan === 'COMPANY_5') {
    price = pricingConfig.monthlyBasic ?? DEFAULT_PRICING_CONFIG.monthlyBasic!;
    matched = true;
  }
  if (plan === 'PRO' || plan === 'COMPANY_10') {
    price = pricingConfig.monthlyPro ?? DEFAULT_PRICING_CONFIG.monthlyPro!;
    matched = true;
  }
  if (plan === 'PREMIUM' || plan === 'COMPANY_15' || plan === 'COMPANY_UNLIMITED') {
    price = pricingConfig.monthlyPremium ?? DEFAULT_PRICING_CONFIG.monthlyPremium!;
    matched = true;
  }

  if (!matched) {
    if (strict) {
      throw new Error(`INVALID_PLAN: unknown plan type "${plan}"`);
    }
    console.warn(`[pricing] unknown current plan "${plan}" — credit treated as 0`);
    return 0;
  }

  const salePercentage = pricingConfig.salePercentage ?? 0;
  if (salePercentage > 0) {
    price = price * (1 - salePercentage / 100);
  }
  return price;
}

export function resolveTargetPrice(
  plan: string,
  pricingConfig: PricingConfig = DEFAULT_PRICING_CONFIG
): number {
  return resolvePlanPriceInternal(plan, pricingConfig, true);
}

export function resolveCurrentPriceForCredit(
  plan: string,
  pricingConfig: PricingConfig = DEFAULT_PRICING_CONFIG
): number {
  return resolvePlanPriceInternal(plan, pricingConfig, false);
}

export async function calculateUpgradeAmount(
  companyData: any,
  targetPlanType: string,
  billingKey: string
): Promise<{ finalAmount: number; monthlyPrice: number }> {
  // 서버 측 결제금액 재계산 (calculate/route.ts와 동일한 로직 — body의 finalAmount는 신뢰하지 않음)
  const pricingRef = getAdminDb().collection('SystemConfig').doc('Pricing');
  const pricingSnap = await pricingRef.get();

  let pricingConfig: PricingConfig = { ...DEFAULT_PRICING_CONFIG };

  if (pricingSnap.exists) {
    pricingConfig = { ...pricingConfig, ...pricingSnap.data() };
  }

  const currentPlanType = companyData?.planType || 'FREE';
  const endDateTimestamp = companyData?.subscription_end_date;
  const targetPrice = resolveTargetPrice(targetPlanType, pricingConfig);

  let finalAmount: number;

  if (currentPlanType === 'FREE' || !endDateTimestamp || !billingKey) {
    // 무료 요금제거나 구독 만료일이 없으면 전액 결제
    finalAmount = targetPrice;
  } else {
    const currentPrice = resolveCurrentPriceForCredit(currentPlanType, pricingConfig);
    const endDate = endDateTimestamp.toDate();
    const now = new Date();

    // 일할 계산 (Proration) — calculate/route.ts와 동일
    let creditAmount = 0;
    const diffTime = endDate.getTime() - now.getTime();

    if (diffTime > 0) {
      const diffDays = diffTime / (1000 * 60 * 60 * 24);
      const dailyValue = currentPrice / 30;
      creditAmount = Math.floor(dailyValue * diffDays);
    }

    if (creditAmount > currentPrice) creditAmount = currentPrice;
    if (creditAmount < 0) creditAmount = 0;

    finalAmount = targetPrice - creditAmount;
    if (finalAmount < 0) finalAmount = 0;

    // 10원 단위 절사 (calculate/route.ts와 동일)
    finalAmount = Math.floor(finalAmount / 10) * 10;
  }

  return { finalAmount, monthlyPrice: targetPrice };
}
