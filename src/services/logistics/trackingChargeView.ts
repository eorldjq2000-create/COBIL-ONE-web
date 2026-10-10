export interface FairUse {
  count: number;
  limit: number | null;
}

export function fairUseOf(
  basis: number,
  plan: { mode: string; includedAtMonth: number | null }
): FairUse {
  const isIncludedOrCoin = plan.mode === 'INCLUDED' || plan.mode === 'COIN';
  return {
    count: basis,
    limit: isIncludedOrCoin && typeof plan.includedAtMonth === 'number' ? plan.includedAtMonth : null,
  };
}

export function chargeView(
  c: { charged: boolean; coins: number; fairUse: FairUse },
  refunded: boolean
): { charged_coins: number; fair_use: FairUse } {
  return {
    charged_coins: c.charged && !refunded ? c.coins : 0,
    fair_use: c.fairUse,
  };
}
