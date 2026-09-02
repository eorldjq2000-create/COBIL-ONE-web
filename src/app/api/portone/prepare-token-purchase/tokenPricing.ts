export interface TokenPricing {
  pricePerToken: number;
  discountToken1k: number;
  discountToken3k: number;
  discountToken5k: number;
}

export async function fetchTokenPricing(adminDb: any): Promise<TokenPricing> {
  const pricingDocSnap = await adminDb.collection('SystemConfig').doc('Pricing').get();
  if (!pricingDocSnap || !pricingDocSnap.exists) {
    throw new Error('TOKEN_PRICING_UNAVAILABLE');
  }
  const data = pricingDocSnap.data() || {};
  return {
    pricePerToken: data.pricePerToken ?? 1.5,
    discountToken1k: data.discountToken1k ?? 10,
    discountToken3k: data.discountToken3k ?? 20,
    discountToken5k: data.discountToken5k ?? 30,
  };
}

export function calculateTokenPurchaseAmount(tokenAmount: number, pricing: TokenPricing): number {
  if (typeof tokenAmount !== 'number' || Number.isNaN(tokenAmount) || !Number.isInteger(tokenAmount) || tokenAmount <= 0) {
    throw new Error('INVALID_TOKEN_AMOUNT');
  }

  const discountRate =
    tokenAmount >= 5000
      ? (pricing.discountToken5k ?? 30)
      : tokenAmount >= 3000
        ? (pricing.discountToken3k ?? 20)
        : tokenAmount >= 1000
          ? (pricing.discountToken1k ?? 10)
          : 0;

  const originalPrice = tokenAmount * (pricing.pricePerToken ?? 1.5);
  return Math.floor(originalPrice * (1 - discountRate / 100));
}
