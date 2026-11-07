import { describe, expect, it } from 'vitest';
import { calcCrp } from '../calc';

const base = {
  start_date: '2026-11-06', end_date: '2026-11-06', bucket_type: 'DAY' as const,
  utilization_rate: 85,
  plans: [{ id: 'p', routing_id: 'r', quantity: '3', scheduled_date: '2026-11-06' }],
  operations: [{ routing_id: 'r', work_center_id: 'wc', setup_minutes: '0', run_minutes: '0.5' }],
  capacities: [{ id: 'wc', equipment_count: 1, daily_hours: '8' }],
};

describe('CRP exact arithmetic and calendar boundaries', () => {
  it('rounds each operation half up before accumulating and charges setup once', () => {
    const result = calcCrp({ ...base, operations: [base.operations[0],
      { ...base.operations[0], setup_minutes: '1', run_minutes: '0.5' }] });
    expect(result[0].load_minutes).toBe('5');
  });

  it('accepts zero quantity, zero time and zero utilization without inventing capacity', () => {
    const result = calcCrp({ ...base, utilization_rate: 0,
      plans: [{ ...base.plans[0], quantity: '0' }] });
    expect(result[0]).toMatchObject({ load_minutes: '0', capacity_minutes: '0',
      utilization_pct: '0', overloaded: false });
  });

  it.each(['-1', ' ', 'NaN', '1e3', '100000000000000.000000', '0.0000001'])(
    'rejects malformed or out-of-range quantity %s', (quantity) => {
      expect(() => calcCrp({ ...base, plans: [{ ...base.plans[0], quantity }] })).toThrow();
    },
  );

  it('keeps the largest numeric(20,6) quantity exact', () => {
    const result = calcCrp({ ...base, plans: [{ ...base.plans[0], quantity: '99999999999999.999999' }],
      operations: [{ ...base.operations[0], run_minutes: '1' }] });
    expect(result[0].load_minutes).toBe('100000000000000');
  });

  it('rejects load overflow rather than truncating numeric(20,4)', () => {
    expect(() => calcCrp({ ...base,
      plans: [{ ...base.plans[0], quantity: '99999999999999.999999' }],
      operations: [{ ...base.operations[0], run_minutes: '9999999999999999.9999' }],
    })).toThrow();
  });

  it('refuses missing routing, unknown capacity, negative time and duplicate plan IDs', () => {
    expect(() => calcCrp({ ...base, operations: [] })).toThrow();
    expect(() => calcCrp({ ...base, capacities: [] })).toThrow();
    expect(() => calcCrp({ ...base, operations: [{ ...base.operations[0], run_minutes: '-1' }] })).toThrow();
    expect(() => calcCrp({ ...base, plans: [base.plans[0], base.plans[0]] })).toThrow();
  });

  it('uses KST calendar dates across a year boundary without host timezone offsets', () => {
    const result = calcCrp({ ...base, start_date: '2026-12-31', end_date: '2027-01-01',
      bucket_type: 'WEEK', plans: [{ ...base.plans[0], scheduled_date: '2027-01-01' }] });
    expect(result[0]).toMatchObject({ bucket_date: '2026-12-28', bucket_end: '2027-01-03',
      bucket: '2026-W53', load_minutes: '2', capacity_minutes: '2040' });
  });

  it('rejects invalid, reversed and unbounded horizons', () => {
    for (const dates of [['2026-02-30', '2026-03-01'], ['2026-11-07', '2026-11-06'],
      ['2026-01-01', '2028-01-01']]) {
      expect(() => calcCrp({ ...base, start_date: dates[0], end_date: dates[1] })).toThrow();
    }
  });

  it('clamps out-of-horizon plans to the nearest legacy bucket', () => {
    const result = calcCrp({ ...base,
      plans: [{ ...base.plans[0], scheduled_date: '2026-01-01' }] });
    expect(result[0].load_minutes).toBe('2');
  });

  it('rejects a week that would produce an unrepresentable five-digit date', () => {
    expect(() => calcCrp({ ...base, start_date: '9999-12-31', end_date: '9999-12-31',
      bucket_type: 'WEEK' })).toThrow();
  });

  it('keeps explicitly configured zero equipment capacity at zero', () => {
    expect(calcCrp({ ...base, capacities: [{ ...base.capacities[0], equipment_count: 0 }] })[0])
      .toMatchObject({ capacity_minutes: '0', overloaded: true, utilization_pct: '999' });
  });
});
