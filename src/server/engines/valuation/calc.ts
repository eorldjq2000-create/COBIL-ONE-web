import type { RoundingMode } from '@/server/finance/tax';

export const MAX_KRW = BigInt('9223372036854775807');
const Q = BigInt(1000000);
const P = BigInt(10000);
const ZERO = BigInt(0);
const MAX_DECIMAL = BigInt('99999999999999999999');

export interface ValuationState {
  quantity: string;
  valueKrw: bigint;
  averageCost: string;
}

export function scaled(value: string, places: 4 | 6): bigint {
  if (!new RegExp(`^\\d{1,${20 - places}}(?:\\.\\d{1,${places}})?$`).test(value)) {
    throw new Error('INVALID_DECIMAL');
  }
  const [whole, fraction = ''] = value.split('.');
  const result = BigInt(whole + fraction.padEnd(places, '0'));
  if (result > MAX_DECIMAL) throw new Error('DECIMAL_OVERFLOW');
  return result;
}

export function decimal(value: bigint, places: 4 | 6): string {
  if (value < ZERO || value > MAX_DECIMAL) throw new Error('DECIMAL_OVERFLOW');
  const digits = value.toString().padStart(places + 1, '0');
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

export function amount(value: bigint): bigint {
  if (value < ZERO || value > MAX_KRW) throw new Error('AMOUNT_OUT_OF_RANGE');
  return value;
}

export function roundRatio(numerator: bigint, denominator: bigint, mode: RoundingMode): bigint {
  if (!['ROUND', 'FLOOR', 'CEIL'].includes(mode) || numerator < ZERO || denominator <= ZERO) {
    throw new Error('INVALID_ROUNDING');
  }
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const increment = mode === 'CEIL' ? remainder > ZERO : mode === 'ROUND' && remainder * BigInt(2) >= denominator;
  return increment ? quotient + BigInt(1) : quotient;
}

function validate(state: ValuationState): bigint {
  const quantity = scaled(state.quantity, 6);
  amount(state.valueKrw);
  scaled(state.averageCost, 4);
  if (quantity === ZERO && state.valueKrw !== ZERO) throw new Error('INVALID_OPENING_BALANCE');
  return quantity;
}

// Formula port: src/lib/inventory/movingAverageValuationEngine.ts:18-46.
// Published whole-won receipt amounts are authoritative; retain four decimal unit costs.
export function inbound(state: ValuationState, quantity: string, valueKrw: bigint,
  mode: RoundingMode = 'ROUND'): ValuationState {
  const current = validate(state);
  const received = scaled(quantity, 6);
  if (received <= ZERO) throw new Error('INVALID_QUANTITY');
  const totalQuantity = current + received;
  const totalValue = amount(state.valueKrw + amount(valueKrw));
  const cost = roundRatio(totalValue * Q * P, totalQuantity, mode);
  return { quantity: decimal(totalQuantity, 6), valueKrw: totalValue, averageCost: decimal(cost, 4) };
}

// Formula port: src/lib/inventory/movingAverageValuationEngine.ts:64-86.
// Reject overselling rather than silently clipping it; clear residual won on the final issue.
export function outbound(state: ValuationState, quantity: string, mode: RoundingMode = 'ROUND') {
  const current = validate(state);
  const issued = scaled(quantity, 6);
  if (issued <= ZERO || issued > current) throw new Error('INSUFFICIENT_INVENTORY');
  const calculated = roundRatio(issued * scaled(state.averageCost, 4), Q * P, mode);
  const costKrw = issued === current || calculated > state.valueKrw ? state.valueKrw : calculated;
  const remaining = current - issued;
  return {
    costKrw,
    state: {
      quantity: decimal(remaining, 6), valueKrw: state.valueKrw - costKrw,
      averageCost: remaining === ZERO ? '0.0000' : state.averageCost,
    },
  };
}
