import { describe, expect, it } from 'vitest';
import { calculateMrp } from '../calc';
import { input, item } from './input';

describe('exact time-phased MRP', () => {
  it('does not create demand from zero or an empty plan', () => {
    expect(calculateMrp(input({ demands: [] })).requirements).toEqual([]);
    expect(calculateMrp(input({ demands: [{ itemId: 'part', quantity: '0',
      date: '2026-01-02' }] })).requirements).toEqual([]);
  });

  it.each(['-1', '', ' ', 'NaN', '1e3', '0.0000001', '100000000000000'])
  ('rejects an invalid quantity %s', (quantity) => {
    expect(() => calculateMrp(input({ demands: [{ itemId: 'part', quantity,
      date: '2026-01-02' }] }))).toThrow();
  });

  it('keeps numeric(20,6) maximum and fractional end units exact', () => {
    const result = calculateMrp(input({ demands: [{ itemId: 'part',
      quantity: '99999999999999.999999', date: '2026-01-02' }] }));
    expect(result.requirements[0].orderQuantity).toBe('99999999999999.999999');
    expect(() => calculateMrp(input({ items: [item('part', { safetyStock: '1' })],
      demands: [{ itemId: 'part', quantity: '99999999999999.999999',
        date: '2026-01-02' }] }))).toThrow();
  });

  it('rounds won half-up without floating point and rejects bigint overflow', () => {
    expect(calculateMrp(input({ items: [item('part', { unitCostKrw: '0.4999' })] }))
      .totalEstimatedCostKrw).toBe('0');
    expect(calculateMrp(input({ items: [item('part', { unitCostKrw: '0.5000' })] }))
      .totalEstimatedCostKrw).toBe('1');
    expect(() => calculateMrp(input({ items: [item('part', {
      unitCostKrw: '9999999999999999.9999' })], demands: [{ itemId: 'part',
      quantity: '1000', date: '2026-01-02' }] }))).toThrow();
  });

  it('carries order surplus and safety stock forward, and excludes late receipts', () => {
    const result = calculateMrp(input({ items: [item('part', { safetyStock: '2',
      minOrderQuantity: '10', orderMultiple: '4' })], stock: [{ itemId: 'part',
      quantity: '3' }], supplies: [{ itemId: 'part', quantity: '50', date: '2026-01-03' }],
      demands: [ { itemId: 'part', quantity: '5', date: '2026-01-01' },
        { itemId: 'part', quantity: '9', date: '2026-01-02' },
        { itemId: 'part', quantity: '20', date: '2026-01-03' } ] }));
    expect(result.requirements.map((r) => r.netQuantity)).toEqual(['4', '1', '0']);
    expect(result.requirements.map((r) => r.orderQuantity)).toEqual(['12', '12', '0']);
    expect(result.requirements.map((r) => r.scheduledReceiptQuantity)).toEqual(['0', '0', '50']);
  });

  it('aggregates shared components before netting and explodes rounded production', () => {
    const result = calculateMrp(input({ items: [item('a', { minOrderQuantity: '3',
      leadTimeDays: 2 }), item('b'), item()],
      boms: ['a', 'b'].map((id) => ({ id, itemId: id, revision: '1',
        validFrom: '2020-01-01', validTo: null, yieldRate: '1',
        components: [{ itemId: 'part', quantity: '2', scrapRate: '0' }] })),
      stock: [{ itemId: 'part', quantity: '3' }],
      demands: [{ itemId: 'a', quantity: '1', date: '2026-01-04' },
        { itemId: 'b', quantity: '1', date: '2026-01-02' }] }));
    expect(result.requirements.find((r) => r.itemId === 'part')).toMatchObject({
      grossQuantity: '8', netQuantity: '5', requirementDate: '2026-01-02' });
  });

  it('rejects cycles even when stock covers all demand', () => {
    expect(() => calculateMrp(input({ stock: [{ itemId: 'part', quantity: '100' }],
      boms: [{ id: 'cycle', itemId: 'part', revision: '1', validFrom: '2020-01-01',
        validTo: null, yieldRate: '1', components: [{ itemId: 'part',
          quantity: '1', scrapRate: '0' }] }] }))).toThrow(/BOM_CYCLE/);
  });

  it('offsets KST calendar dates over leap day and year boundaries', () => {
    const run = (date: string, days: number) => calculateMrp(input({
      items: [item('part', { leadTimeDays: days })], demands: [{ itemId: 'part',
        quantity: '1', date }] })).requirements[0].orderDate;
    expect(run('2024-03-01', 1)).toBe('2024-02-29');
    expect(run('2026-01-01', 1)).toBe('2025-12-31');
    expect(() => run('2026-02-30', 0)).toThrow();
  });
});
