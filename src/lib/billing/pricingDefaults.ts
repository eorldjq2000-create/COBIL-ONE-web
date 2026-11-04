/**
 * 기본 요금 및 원가 상수 정의 (정본 SPEC §6, §7)
 * - 홈택스 자동수집: 40,000원/월 (원가 30,000원)
 * - 은행 계좌 자동수집: 7,000원/월·계좌 (원가 5,000원)
 * - 세금계산서 발행: 200토큰/건 (원가 200원 상당)
 */

export const DEFAULT_PRICING = {
  addon_hometax_monthly: 40000,
  addon_bank_monthly_per_account: 7000,
  tax_invoice_tokens_per_issue: 200,
  pricePerToken: 1.5,
  maxTokenDiscountRate: 0.3,
} as const;

export const ADDON_COSTS = {
  hometaxMonthly: 30000,
  bankMonthlyPerAccount: 5000,
  taxInvoicePerIssue: 200,
} as const;

export function resolvePricingNumber(
  pricingConfig: Record<string, unknown> | null | undefined,
  key: string,
  fallback: number
): number {
  if (!pricingConfig) return fallback;
  const val = pricingConfig[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

export function getAddonHometaxPrice(pricingConfig?: Record<string, unknown> | null): number {
  return resolvePricingNumber(
    pricingConfig,
    'addon_hometax_monthly',
    DEFAULT_PRICING.addon_hometax_monthly
  );
}

export function getAddonBankPricePerAccount(pricingConfig?: Record<string, unknown> | null): number {
  return resolvePricingNumber(
    pricingConfig,
    'addon_bank_monthly_per_account',
    DEFAULT_PRICING.addon_bank_monthly_per_account
  );
}

export function getTaxInvoiceTokensPerIssue(pricingConfig?: Record<string, unknown> | null): number {
  return resolvePricingNumber(
    pricingConfig,
    'tax_invoice_tokens_per_issue',
    DEFAULT_PRICING.tax_invoice_tokens_per_issue
  );
}

export function getPricePerToken(pricingConfig?: Record<string, unknown> | null): number {
  return resolvePricingNumber(pricingConfig, 'pricePerToken', DEFAULT_PRICING.pricePerToken);
}

/**
 * 토큰 개수를 원화로 환산 (정가 및 최대 묶음 할인 30% 적용가)
 */
export function calculateTokenCostKrw(tokens: number, pricePerToken = DEFAULT_PRICING.pricePerToken): {
  listPriceKrw: number;
  maxDiscountKrw: number;
  belowCost: boolean;
} {
  const safeTokens = Math.max(0, tokens);
  const listPriceKrw = Math.round(safeTokens * pricePerToken);
  const effectivePricePerToken = pricePerToken * (1 - DEFAULT_PRICING.maxTokenDiscountRate);
  const maxDiscountKrw = Math.round(safeTokens * effectivePricePerToken);
  const belowCost = maxDiscountKrw < ADDON_COSTS.taxInvoicePerIssue;

  return { listPriceKrw, maxDiscountKrw, belowCost };
}
