import { decimal, money, roundRatio, ZERO } from './calcMoney';

/** Largest remainder, stable input order for ties. The pool is conserved exactly. */
export function allocate(pool: bigint, weights: bigint[]): bigint[] {
  money(pool);
  if (pool < ZERO || weights.some((weight) => weight < ZERO)) throw new RangeError('NEGATIVE_INPUT');
  const total = weights.reduce((sum, weight) => sum + weight, ZERO);
  if (pool === ZERO) return weights.map(() => ZERO);
  if (total === ZERO) throw new RangeError('MISSING_ALLOCATION_BASIS');
  const result = weights.map((weight) => pool * weight / total);
  let remaining = pool - result.reduce((sum, amount) => sum + amount, ZERO);
  const ranked = weights.map((weight, index) => ({ index, remainder: pool * weight % total }))
    .sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (const { index } of ranked) {
    if (remaining === ZERO) break;
    result[index] += BigInt(1);
    remaining -= BigInt(1);
  }
  return result;
}

/** Monthly weighted average: finished output versus remaining planned units, WIP receives the remainder. */
export function splitWip(amount: bigint, completed: string, available: string) {
  money(amount);
  const output = decimal(completed, 6);
  const units = decimal(available, 6);
  if (amount < ZERO || units <= ZERO || output < ZERO || output > units) {
    throw new RangeError('INVALID_WIP_BASIS');
  }
  const finished = money(roundRatio(amount * output, units));
  return { finished, wip: amount - finished };
}
