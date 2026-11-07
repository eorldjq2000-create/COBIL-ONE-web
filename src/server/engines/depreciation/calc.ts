import {
  CalculationError, ZERO, min, max, round,
  type CalculationAsset, type CalculationEvent, type FrozenAmount, type ScheduleRow,
} from './calcTypes';
import { monthAt, monthEnd } from './calendar';
import { validateCalculation } from './calcValidation';

// Source: src/lib/finance/depreciationCalculator.ts:32-77 (annual rate and rounding).
// ceil((1 - 0.05 ** (12 / lifeMonths)) * 1000), evaluated with integer inequalities.
export function decliningRatePermille(lifeMonths: number): bigint {
  let low = BigInt(0);
  let high = BigInt(1000);
  const exponent = BigInt(lifeMonths);
  const limit = high ** exponent;
  while (low < high) {
    const middle = (low + high + BigInt(1)) / BigInt(2);
    if ((middle ** exponent) * (BigInt(20) ** BigInt(12)) <= limit) low = middle;
    else high = middle - BigInt(1);
  }
  return BigInt(1000) - low;
}

// Source: src/lib/finance/fixedAssets/schedule.ts:52-151.
// Explicit residual (including zero) and impairment/disposal adjustments follow PLAN.md.
export function calculateSchedule(
  asset: CalculationAsset, events: readonly CalculationEvent[] = [],
  frozen: readonly FrozenAmount[] = [],
): ScheduleRow[] {
  const ordered = [...events].sort((a, b) => a.date.localeCompare(b.date) ||
    (a.type === 'DISPOSAL' ? 1 : b.type === 'DISPOSAL' ? -1 : a.type.localeCompare(b.type)));
  validateCalculation(asset, ordered, frozen);
  const fixed = new Map(frozen.map((row) => [row.month, row.amount]));
  const rate = asset.method === 'DECLINING_BALANCE' ? decliningRatePermille(asset.lifeMonths) : ZERO;
  const rows: ScheduleRow[] = [];
  let book = asset.cost;
  let base = round(asset.cost - asset.residual, BigInt(asset.lifeMonths));
  let annual = ZERO;
  let spent = ZERO;
  let blockEnd = 0;
  let recalculate = true;
  let disposed = false;
  let eventIndex = 0;

  for (let index = 0; index < asset.lifeMonths; index++) {
    const month = monthAt(asset.acquiredOn.slice(0, 7), index);
    if (asset.method === 'DECLINING_BALANCE' && (recalculate || index % 12 === 0)) {
      blockEnd = Math.min((Math.floor(index / 12) + 1) * 12, asset.lifeMonths) - 1;
      annual = blockEnd === asset.lifeMonths - 1 ? book - asset.residual :
        min(round(book * rate, BigInt(1000)), book - asset.residual);
      base = round(annual, BigInt(blockEnd - index + 1));
      spent = ZERO;
    }
    recalculate = false;
    let planned = base;
    if (asset.method === 'DECLINING_BALANCE' && index === blockEnd) planned = max(annual - spent, ZERO);
    if (index === asset.lifeMonths - 1) planned = book - asset.residual;
    const cap = disposed ? ZERO : max(book - asset.residual, ZERO);
    const amount = fixed.get(month) ?? min(planned, cap);
    if (amount > cap) throw new CalculationError();
    book -= amount;
    spent += amount;

    while (eventIndex < ordered.length && ordered[eventIndex].date.slice(0, 7) === month) {
      const event = ordered[eventIndex++];
      if (event.type === 'IMPAIRMENT') {
        const loss = event.amount!;
        if (loss > book - asset.residual) throw new CalculationError();
        book -= loss;
        recalculate = true;
        if (index + 1 < asset.lifeMonths) base = round(book - asset.residual, BigInt(asset.lifeMonths - index - 1));
      } else if (event.type === 'DISPOSAL') {
        disposed = true;
      }
    }
    rows.push({ month, postingDate: monthEnd(month), amount, bookValueAfter: book });
  }
  return rows;
}
