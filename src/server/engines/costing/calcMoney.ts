export const ZERO = BigInt(0);
export const ONE = BigInt(1);
export const QUANTITY_SCALE = BigInt(1000000);
export const RATE_SCALE = BigInt(10000);
const MAX = BigInt('9223372036854775807');
const MIN = -MAX - ONE;

export function decimal(value: string, scale: number): bigint {
  if (!/^-?\d{1,20}(?:\.\d+)?$/.test(value)) throw new RangeError('INVALID_DECIMAL');
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  if (fraction.length > scale) throw new RangeError('DECIMAL_PRECISION');
  const result = BigInt(whole + fraction.padEnd(scale, '0'));
  return negative ? -result : result;
}

export function quantityString(value: bigint): string {
  if (value < ZERO) throw new RangeError('NEGATIVE_QUANTITY');
  const whole = value / QUANTITY_SCALE;
  const fraction = (value % QUANTITY_SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function money(value: bigint): bigint {
  if (value < MIN || value > MAX) throw new RangeError('MONEY_OVERFLOW');
  return value;
}

// Source: src/lib/costing/varianceEngine.ts:57-65,83-109 (Math.round, signed ties toward +infinity).
export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= ZERO) throw new RangeError('INVALID_DENOMINATOR');
  let quotient = numerator / denominator;
  let remainder = numerator % denominator;
  if (remainder < ZERO) {
    quotient -= ONE;
    remainder += denominator;
  }
  return quotient + (remainder * BigInt(2) >= denominator ? ONE : ZERO);
}

export function unitAmount(unitPrice: string, quantity: string): bigint {
  const price = decimal(unitPrice, 4);
  const qty = decimal(quantity, 6);
  if (price < ZERO || qty < ZERO) throw new RangeError('NEGATIVE_INPUT');
  return money(roundRatio(price * qty, RATE_SCALE * QUANTITY_SCALE));
}

export function laborAmount(minutes: string, rate: string): bigint {
  const time = decimal(minutes, 4);
  const price = decimal(rate, 4);
  if (time < ZERO || price < ZERO) throw new RangeError('NEGATIVE_INPUT');
  return money(roundRatio(time * price, RATE_SCALE * RATE_SCALE * BigInt(60)));
}
