import { describe, expect, it } from 'vitest';
import { loadByBucket } from '@/lib/production/crp/crpEngine';
import { calcCrp } from '../calc';

const cases = [
  { name: 'weekly-normal', quantity: 800, minutes: 2, day: '2026-11-04',
    start: '2026-11-02', end: '2026-11-08', type: 'WEEK' as const,
    expected: [1600, 2040, 78, 'NORMAL'] },
  { name: 'weekly-overload', quantity: 800, minutes: 3, day: '2026-11-04',
    start: '2026-11-02', end: '2026-11-08', type: 'WEEK' as const,
    expected: [2400, 2040, 118, 'OVERLOAD'] },
  { name: 'daily-rounding', quantity: 3, minutes: 0.5, day: '2026-11-06',
    start: '2026-11-06', end: '2026-11-06', type: 'DAY' as const,
    expected: [2, 408, 0, 'NORMAL'] },
  { name: 'weekend-zero-capacity', quantity: 1, minutes: 1, day: '2026-11-07',
    start: '2026-11-07', end: '2026-11-07', type: 'DAY' as const,
    expected: [1, 0, 999, 'OVERLOAD'] },
];

describe('CRP legacy observations', () => {
  for (const c of cases) {
    it(c.name, () => {
      const old = loadByBucket(
        [{ id: 'p', item_code: 'item', quantity: c.quantity, scheduled_date: c.day }],
        [{ item: 'item', stationName: 'wc', standard_hours: c.minutes / 60 }],
        { wc: { workcenter: 'wc', equipment_count: 1, daily_hours: 8 } },
        { startDate: c.start, endDate: c.end, bucketType: c.type, utilizationRate: 85 },
      ).heatmap[0];
      const observed = [old.load_min, old.capacity_min, old.util, old.status];
      console.log(c.name, JSON.stringify(observed));
      expect(observed).toEqual(c.expected);
      const current = calcCrp({
        start_date: c.start, end_date: c.end, bucket_type: c.type, utilization_rate: 85,
        plans: [{ id: 'p', routing_id: 'r', quantity: String(c.quantity), scheduled_date: c.day }],
        operations: [{ routing_id: 'r', work_center_id: 'wc', setup_minutes: '0', run_minutes: String(c.minutes) }],
        capacities: [{ id: 'wc', equipment_count: 1, daily_hours: '8' }],
      })[0];
      expect([current.load_minutes, current.capacity_minutes, current.utilization_pct, current.status])
        .toEqual(c.expected.map(String));
    });
  }
});
