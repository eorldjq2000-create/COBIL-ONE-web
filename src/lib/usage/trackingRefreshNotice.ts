import { isMonthId } from './usageMonthWindow';

export interface TrackingNoticeRow {
  count: number;
  included: number | null;
  coins_per_extra: number | null;
  charging: boolean;
}

export function countNewlyTracked(waybills: readonly unknown[], currentMonth: string): number {
  if (!isMonthId(currentMonth)) {
    throw new Error('INVALID_MONTH');
  }
  const target = `${currentMonth.slice(0, 4)}-${currentMonth.slice(4, 6)}`;
  let newlyTracked = 0;

  for (const wb of waybills) {
    if (!wb || typeof wb !== 'object') {
      newlyTracked += 1;
      continue;
    }
    const record = wb as Record<string, unknown>;
    if (record.tracked_month !== target) {
      newlyTracked += 1;
    }
  }

  return newlyTracked;
}

export function expectedRefreshCoins(row: TrackingNoticeRow, newlyTracked: number): number {
  if (!row.charging || row.included === null || row.coins_per_extra === null) {
    return 0;
  }
  const basis = row.count + Math.max(0, newlyTracked);
  return basis > row.included ? row.coins_per_extra : 0;
}
