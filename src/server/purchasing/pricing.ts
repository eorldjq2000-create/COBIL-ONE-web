export function calculateLineAmounts(
  quantity: string | number,
  unitPrice: string | number
): { supply_amount_krw: string; tax_amount_krw: string } {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  if (isNaN(qty) || isNaN(price) || qty <= 0 || price < 0) {
    throw new Error('올바르지 않은 수량 또는 단가입니다');
  }
  const supply = Math.round(qty * price);
  const tax = Math.round(supply * 0.1);
  return {
    supply_amount_krw: String(supply),
    tax_amount_krw: String(tax),
  };
}

export function sumLineAmounts(
  lines: Array<{ supply_amount_krw?: string | number; tax_amount_krw?: string | number }>
): {
  supply_amount_krw: string;
  tax_amount_krw: string;
  total_amount_krw: string;
} {
  let totalSupply = 0;
  let totalTax = 0;
  for (const line of lines) {
    totalSupply += Number(line.supply_amount_krw || 0);
    totalTax += Number(line.tax_amount_krw || 0);
  }
  return {
    supply_amount_krw: String(totalSupply),
    tax_amount_krw: String(totalTax),
    total_amount_krw: String(totalSupply + totalTax),
  };
}

export function checkDiscrepancy(
  poQuantity: string | number,
  matchedQuantity: string | number,
  poAmount: string | number,
  matchedAmount: string | number,
  tolerancePercent = 0
): { isDiscrepant: boolean; reason?: string } {
  const pQty = Number(poQuantity);
  const mQty = Number(matchedQuantity);
  const pAmt = Number(poAmount);
  const mAmt = Number(matchedAmount);

  if (mQty > pQty * (1 + tolerancePercent / 100)) {
    return {
      isDiscrepant: true,
      reason: `대사 수량(${mQty})이 발주 수량(${pQty})을 초과합니다`,
    };
  }

  if (mAmt > pAmt * (1 + tolerancePercent / 100)) {
    return {
      isDiscrepant: true,
      reason: `대사 금액(${mAmt})이 발주 금액(${pAmt})을 초과합니다`,
    };
  }

  return { isDiscrepant: false };
}
