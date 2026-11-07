export type DepreciationMethod = 'STRAIGHT_LINE' | 'DECLINING_BALANCE';

export interface CalculationAsset {
  cost: bigint;
  residual: bigint;
  lifeMonths: number;
  method: DepreciationMethod;
  acquiredOn: string;
}

export interface CalculationEvent {
  type: string;
  date: string;
  amount: bigint | null;
}

export interface FrozenAmount {
  month: string;
  amount: bigint;
}

export interface ScheduleRow {
  month: string;
  postingDate: string;
  amount: bigint;
  bookValueAfter: bigint;
}

export class CalculationError extends Error {
  constructor() {
    super('INVALID_DEPRECIATION_INPUT');
  }
}

export const ZERO = BigInt(0);
export const MAX_KRW = BigInt('9223372036854775807');
export const min = (left: bigint, right: bigint) => left < right ? left : right;
export const max = (left: bigint, right: bigint) => left > right ? left : right;
export const round = (value: bigint, divisor: bigint) =>
  (value * BigInt(2) + divisor) / (divisor * BigInt(2));
