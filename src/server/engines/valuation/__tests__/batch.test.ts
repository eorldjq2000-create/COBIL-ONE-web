import { describe, expect, it } from 'vitest';
import { calculateBatch, type Movement } from '../calcBatch';

const receipt: Movement = {
  id: 'receipt', item_id: 'item', movement_date: '2026-11-01',
  quantity: '2.000000', amount_krw: '201', from_location_id: null, to_location_id: 'location',
};

describe('PGR5 valuation ordered movement calculation', () => {
  it('values receipts, internal transfers and issues and retains four decimal unit costs', () => {
    const result = calculateBatch([receipt,
      { ...receipt, id: 'transfer', quantity: '1', from_location_id: 'a', to_location_id: 'b' },
      { ...receipt, id: 'issue', quantity: '1', from_location_id: 'a', to_location_id: null },
    ], new Map(), 'ROUND');
    expect(result.rows.map(row => row.totalCost)).toEqual(['201', '0', '101']);
    expect(result.rows.map(row => row.quantity)).toEqual(['2.000000', '0.000000', '-1.000000']);
    expect(result.rows[0].unitCost).toBe('100.5000');
    expect(result.summary).toEqual({ receipt_cost_krw: '201', issue_cost_krw: '101', inventory_value_krw: '100' });
  });

  it('includes untouched opening balances in its ending summary', () => {
    const opening = new Map([['other', { quantity: '3', valueKrw: BigInt(77), averageCost: '25.6667' }]]);
    expect(calculateBatch([receipt], opening, 'ROUND').summary.inventory_value_krw).toBe('278');
    expect(opening.get('item')).toBeUndefined();
  });

  it('rejects invalid endpoints and transfer or issue quantities above the opening inventory', () => {
    expect(() => calculateBatch([{ ...receipt, to_location_id: null }], new Map(), 'ROUND')).toThrow();
    expect(() => calculateBatch([{ ...receipt, from_location_id: 'same', to_location_id: 'same' }], new Map(), 'ROUND')).toThrow();
    expect(() => calculateBatch([{ ...receipt, from_location_id: 'a' }], new Map(), 'ROUND')).toThrow();
    expect(() => calculateBatch([{ ...receipt, from_location_id: 'a', to_location_id: null }], new Map(), 'ROUND')).toThrow();
  });
});
