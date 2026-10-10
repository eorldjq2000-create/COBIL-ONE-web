import { describe, it, expect } from 'vitest';
import { summarizeFreight, type FreightCostLike } from './freightSummary';

describe('freightSummary', () => {
  it('groups and sorts rows by HIRED -> PARCEL -> OWN, and vendor code point order', () => {
    const costs: FreightCostLike[] = [
      { type: 'OWN', vendor_name: '직영팀', amount: 50000, billed_amount: null, confirmed: true },
      { type: 'PARCEL', vendor_name: 'CJ대한통운', amount: 3000, billed_amount: 3200, confirmed: true },
      { type: 'HIRED', vendor_name: '을지물류', amount: 150000, billed_amount: 150000, confirmed: true },
      { type: 'HIRED', vendor_name: '가람운수', amount: 200000, billed_amount: 210000, confirmed: false },
    ];

    const res = summarizeFreight(costs);

    expect(res.rows.map(r => `${r.type}:${r.vendor}`)).toEqual([
      'HIRED:가람운수',
      'HIRED:을지물류',
      'PARCEL:CJ대한통운',
      'OWN:자차',
    ]);
  });

  it('calculates diff ONLY when both ledger amount and billed amount exist', () => {
    const costs: FreightCostLike[] = [
      // Both exist: diff = 500
      { type: 'HIRED', vendor_name: 'A물류', amount: 10000, billed_amount: 10500, confirmed: true },
      // Only ledger exists: diff not changed
      { type: 'HIRED', vendor_name: 'A물류', amount: 20000, billed_amount: null, confirmed: true },
      // Only billed exists: diff not changed
      { type: 'HIRED', vendor_name: 'A물류', amount: null, billed_amount: 30000, confirmed: true },
    ];

    const res = summarizeFreight(costs);
    expect(res.rows).toHaveLength(1);
    const row = res.rows[0];
    expect(row.count).toBe(3);
    expect(row.ledger_sum).toBe(30000);
    expect(row.billed_sum).toBe(40500);
    expect(row.diff).toBe(500); // 10500 - 10000 = 500
    expect(res.total.diff).toBe(500);
  });

  it('treats null/undefined amounts as 0 in sums', () => {
    const costs: FreightCostLike[] = [
      { type: 'HIRED', vendor_name: 'A', amount: null, billed_amount: null, confirmed: true },
      { type: 'HIRED', vendor_name: 'A', amount: undefined, billed_amount: undefined, confirmed: true },
    ];

    const res = summarizeFreight(costs);
    expect(res.rows[0].ledger_sum).toBe(0);
    expect(res.rows[0].billed_sum).toBe(0);
    expect(res.rows[0].diff).toBe(0);
  });

  it('counts missing or false confirmed as unconfirmed', () => {
    const costs: FreightCostLike[] = [
      { type: 'HIRED', vendor_name: 'A', amount: 100, confirmed: true },
      { type: 'HIRED', vendor_name: 'A', amount: 200, confirmed: false },
      { type: 'HIRED', vendor_name: 'A', amount: 300 }, // undefined
    ];

    const res = summarizeFreight(costs);
    expect(res.rows[0].unconfirmed).toBe(2);
    expect(res.total.unconfirmed).toBe(2);
  });

  it('groups all OWN items under "자차" regardless of vendor_name', () => {
    const costs: FreightCostLike[] = [
      { type: 'OWN', vendor_name: '소속A', amount: 100, confirmed: true },
      { type: 'OWN', vendor_name: '소속B', amount: 200, confirmed: true },
      { type: 'OWN', vendor_name: null, amount: 300, confirmed: true },
    ];

    const res = summarizeFreight(costs);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].vendor).toBe('자차');
    expect(res.rows[0].count).toBe(3);
    expect(res.rows[0].ledger_sum).toBe(600);
  });

  it('labels empty or whitespace-only vendor names appropriately', () => {
    const costs: FreightCostLike[] = [
      { type: 'HIRED', vendor_name: '', amount: 100, confirmed: true },
      { type: 'HIRED', vendor_name: '   ', amount: 200, confirmed: true },
      { type: 'PARCEL', vendor_name: null, amount: 300, confirmed: true },
    ];

    const res = summarizeFreight(costs);
    expect(res.rows[0].vendor).toBe('(업체 없음)');
    expect(res.rows[0].count).toBe(2);
    expect(res.rows[1].vendor).toBe('(택배사 없음)');
    expect(res.rows[1].count).toBe(1);
  });

  it('returns empty rows and zero total on empty array', () => {
    const res = summarizeFreight([]);
    expect(res.rows).toEqual([]);
    expect(res.total).toEqual({
      count: 0,
      ledger_sum: 0,
      billed_sum: 0,
      diff: 0,
      unconfirmed: 0,
    });
  });

  it('accurately computes sum for large datasets (e.g. 100,000,000 x 5000)', () => {
    const costs: FreightCostLike[] = [];
    for (let i = 0; i < 5000; i++) {
      costs.push({
        type: 'HIRED',
        vendor_name: '대형물류',
        amount: 100_000_000,
        billed_amount: 100_000_000,
        confirmed: true,
      });
    }

    const res = summarizeFreight(costs);
    expect(res.total.count).toBe(5000);
    expect(res.total.ledger_sum).toBe(500_000_000_000);
    expect(res.total.billed_sum).toBe(500_000_000_000);
    expect(res.total.diff).toBe(0);
  });
});
