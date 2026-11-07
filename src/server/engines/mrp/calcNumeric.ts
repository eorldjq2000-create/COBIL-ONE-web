import { MrpCalculationError } from './types';

export const SCALE = BigInt(1000000);
const MAX_QUANTITY = BigInt('99999999999999999999');
export const MAX_WON = BigInt('9223372036854775807');
const ZERO = BigInt(0);
const ONE = BigInt(1);

export function quantity(value: string, signed = false): bigint {
  if (typeof value !== 'string' || !/^-?\d{1,14}(\.\d{1,6})?$/.test(value)) {
    throw new MrpCalculationError('INVALID_QUANTITY');
  }
  const negative = value.startsWith('-');
  const [integer, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const result = BigInt(integer + fraction.padEnd(6, '0')) * (negative ? -ONE : ONE);
  if ((!signed && result < ZERO) || result > MAX_QUANTITY || result < -MAX_QUANTITY) {
    throw new MrpCalculationError('QUANTITY_OUT_OF_RANGE');
  }
  return result;
}

export function quantityText(value: bigint): string {
  if (value > MAX_QUANTITY || value < -MAX_QUANTITY) {
    throw new MrpCalculationError('QUANTITY_OUT_OF_RANGE');
  }
  const absolute = value < ZERO ? -value : value;
  const fraction = (absolute % SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  return `${value < ZERO ? '-' : ''}${absolute / SCALE}${fraction ? `.${fraction}` : ''}`;
}

export const ceilDivide = (a: bigint, b: bigint): bigint => (a + b - ONE) / b;

// Ported rule: src/lib/mrp/bomExplosionEngine.ts:149-160 (netting and MOQ/pack rounding).
export function roundedOrder(net: bigint, minimum: bigint, multiple: bigint): bigint {
  if (multiple <= ZERO) throw new MrpCalculationError('INVALID_ORDER_MULTIPLE');
  if (net <= ZERO) return ZERO;
  return ceilDivide(net > minimum ? net : minimum, multiple) * multiple;
}

export function costInWon(order: bigint, price: string): bigint {
  if (typeof price !== 'string' || !/^\d{1,16}(\.\d{1,4})?$/.test(price)) {
    throw new MrpCalculationError('INVALID_UNIT_COST');
  }
  const [integer, fraction = ''] = price.split('.');
  const scaledPrice = BigInt(integer + fraction.padEnd(4, '0'));
  const divisor = SCALE * BigInt(10000);
  const result = (order * scaledPrice + divisor / BigInt(2)) / divisor;
  if (result > MAX_WON) throw new MrpCalculationError('AMOUNT_OUT_OF_RANGE');
  return result;
}
