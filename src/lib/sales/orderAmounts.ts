export const MAX_UNIT_PRICE = 1_000_000_000;
export const MAX_QUANTITY = 10_000_000;

export interface LineAmountInput {
  quantity: number;
  unit_price: number;
  vat_included?: boolean;
}

export interface LineAmountResult {
  quantity: number;
  unit_price: number;
  supply_amount: number;
  vat: number;
  total_amount: number;
}

export interface OrderAmountsResult {
  total_supply_amount: number;
  total_vat: number;
  total_amount: number;
  items: LineAmountResult[];
}

export class AmountOverflowError extends Error {
  readonly code = 'AMOUNT_OVERFLOW';
  constructor(message = '금액 또는 수량이 안전 정수 범위를 초과했습니다.') {
    super(message);
    this.name = 'AmountOverflowError';
  }
}

export class InvalidAmountError extends Error {
  readonly code = 'INVALID_PRICE';
  constructor(message = '단가 또는 수량이 올바르지 않습니다.') {
    super(message);
    this.name = 'InvalidAmountError';
  }
}

export function assertSafeInteger(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value < 0) {
    throw new AmountOverflowError(`${fieldName} 계산 결과가 안전 정수 범위를 초과했습니다: ${value}`);
  }
}

export function vatOf(supply: number): number {
  const vat = Math.floor(supply * 0.1);
  assertSafeInteger(vat, 'vat');
  return vat;
}

export function calculateLineAmount(input: LineAmountInput): LineAmountResult {
  const { quantity, unit_price, vat_included = false } = input;

  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
    throw new InvalidAmountError(`수량은 1 이상 ${MAX_QUANTITY.toLocaleString()} 이하의 정수여야 합니다.`);
  }

  if (!Number.isFinite(unit_price) || unit_price < 0 || unit_price > MAX_UNIT_PRICE) {
    throw new InvalidAmountError(`단가는 0 이상 ${MAX_UNIT_PRICE.toLocaleString()} 이하의 정수여야 합니다.`);
  }

  const rawQty = Math.floor(quantity);

  let supply_amount = 0;
  let vat = 0;
  let total_amount = 0;

  if (vat_included) {
    const rawTotal = Math.floor(unit_price * rawQty);
    assertSafeInteger(rawTotal, '총액');
    total_amount = rawTotal;
    supply_amount = Math.floor((total_amount * 10) / 11);
    assertSafeInteger(supply_amount, '공급가');
    vat = total_amount - supply_amount;
    assertSafeInteger(vat, '부가세');
  } else {
    supply_amount = Math.floor(unit_price * rawQty);
    assertSafeInteger(supply_amount, '공급가');
    vat = vatOf(supply_amount);
    assertSafeInteger(vat, '부가세');
    total_amount = supply_amount + vat;
    assertSafeInteger(total_amount, '총액');
  }

  return {
    quantity: rawQty,
    unit_price,
    supply_amount,
    vat,
    total_amount,
  };
}

export function calculateOrderAmounts(
  items: Array<{ quantity: number; unit_price: number }>,
  vat_included = false
): OrderAmountsResult {
  let total_supply_amount = 0;
  let total_vat = 0;

  const calculatedItems = items.map((item) => {
    const line = calculateLineAmount({
      quantity: item.quantity,
      unit_price: item.unit_price,
      vat_included,
    });
    total_supply_amount += line.supply_amount;
    total_vat += line.vat;
    assertSafeInteger(total_supply_amount, '누적 공급가');
    assertSafeInteger(total_vat, '누적 부가세');
    return line;
  });

  const total_amount = total_supply_amount + total_vat;
  assertSafeInteger(total_amount, '누적 총액');

  return {
    total_supply_amount,
    total_vat,
    total_amount,
    items: calculatedItems,
  };
}
