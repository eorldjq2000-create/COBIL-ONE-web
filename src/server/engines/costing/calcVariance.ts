import { decimal, laborAmount, money, RATE_SCALE, roundRatio, unitAmount, ZERO } from './calcMoney';

export interface StandardInput {
  quantity: string;
  material: string;
  labor: string;
  overhead: string;
  minutes: string;
  rate: string;
}
export interface ActualInput {
  material: bigint;
  minutes: string;
  rate: string;
  overhead: bigint;
}

// Bigint port of src/lib/costing/varianceEngine.ts:26,49 (cause selection and order variance).
// Quantity <= 0 is rejected instead of the legacy fallback of one fictitious unit.
export function calculateVariance(std: StandardInput, act: ActualInput) {
  if (decimal(std.quantity, 6) <= ZERO) throw new RangeError('INVALID_QUANTITY');
  if (decimal(std.minutes, 4) < ZERO || decimal(std.rate, 4) < ZERO) throw new RangeError('NEGATIVE_INPUT');
  const standard_material_cost = unitAmount(std.material, std.quantity);
  const standard_labor_cost = unitAmount(std.labor, std.quantity);
  const standard_overhead_cost = unitAmount(std.overhead, std.quantity);
  const actual_material_cost = money(act.material);
  const actual_labor_cost = laborAmount(act.minutes, act.rate);
  const actual_overhead_cost = money(act.overhead);
  if (actual_material_cost < ZERO || actual_overhead_cost < ZERO) throw new RangeError('NEGATIVE_INPUT');
  const standard_total_cost = money(standard_material_cost + standard_labor_cost + standard_overhead_cost);
  const actual_total_cost = money(actual_material_cost + actual_labor_cost + actual_overhead_cost);
  const material_price_variance = money(actual_material_cost - standard_material_cost);
  const material_qty_variance = ZERO;
  const labor_rate_variance = money(roundRatio(
    (decimal(act.rate, 4) - decimal(std.rate, 4)) * decimal(act.minutes, 4),
    RATE_SCALE * RATE_SCALE * BigInt(60),
  ));
  const standardMinutes = decimal(std.minutes, 4) * decimal(std.quantity, 6);
  const labor_eff_variance = money(roundRatio(
    (decimal(act.minutes, 4) * BigInt(1000000) - standardMinutes) * decimal(std.rate, 4),
    BigInt(1000000) * RATE_SCALE * RATE_SCALE * BigInt(60),
  ));
  const overhead_variance = money(actual_overhead_cost - standard_overhead_cost);
  const causes = [
    ['재료 가격', material_price_variance], ['재료 수량', material_qty_variance],
    ['노무 임률', labor_rate_variance], ['노무 능률', labor_eff_variance], ['간접비', overhead_variance],
  ] as const;
  let primary_cause: string = '차이 없음';
  let largest = ZERO;
  for (const [cause, amount] of causes) {
    const absolute = amount < ZERO ? -amount : amount;
    if (absolute > largest) { largest = absolute; primary_cause = cause; }
  }
  return {
    standard_material_cost, standard_labor_cost, standard_overhead_cost, standard_total_cost,
    actual_material_cost, actual_labor_cost, actual_overhead_cost, actual_total_cost,
    total_variance: money(actual_total_cost - standard_total_cost), material_price_variance,
    material_qty_variance, labor_rate_variance, labor_eff_variance, overhead_variance, primary_cause,
  };
}
