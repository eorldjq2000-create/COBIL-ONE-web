import {
  CalculationError, MAX_KRW, ZERO,
  type CalculationAsset, type CalculationEvent, type FrozenAmount,
} from './calcTypes';
import { assertBusinessDate, monthAt, monthIndex } from './calendar';

export function validateCalculation(
  asset: CalculationAsset, events: readonly CalculationEvent[], frozen: readonly FrozenAmount[],
): void {
  const { cost, residual, lifeMonths, method, acquiredOn } = asset;
  if (typeof cost !== 'bigint' || typeof residual !== 'bigint' || cost < ZERO || cost > MAX_KRW ||
      residual < ZERO || residual > cost || !Number.isInteger(lifeMonths) ||
      lifeMonths < 1 || lifeMonths > 1200 || !['STRAIGHT_LINE', 'DECLINING_BALANCE'].includes(method)) {
    throw new CalculationError();
  }
  assertBusinessDate(acquiredOn);
  const start = acquiredOn.slice(0, 7);
  monthAt(start, lifeMonths - 1);
  let disposed = false;
  for (const event of events) {
    assertBusinessDate(event.date);
    if (event.date < acquiredOn || disposed) throw new CalculationError();
    if (event.type === 'IMPAIRMENT') {
      if (typeof event.amount !== 'bigint' || event.amount < ZERO || event.amount > cost) {
        throw new CalculationError();
      }
    } else if (event.type === 'DISPOSAL') {
      disposed = true;
    } else if (!['ACQUISITION', 'TRANSFER'].includes(event.type)) {
      throw new CalculationError();
    }
  }
  const seen = new Set<string>();
  for (const row of frozen) {
    const offset = monthIndex(row.month) - monthIndex(start);
    if (seen.has(row.month) || offset < 0 || offset >= lifeMonths ||
        typeof row.amount !== 'bigint' || row.amount < ZERO || row.amount > cost) {
      throw new CalculationError();
    }
    seen.add(row.month);
  }
}
