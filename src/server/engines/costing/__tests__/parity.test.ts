import { describe, expect, it } from 'vitest';
import { calculateOrderVariance } from '@/lib/costing/varianceEngine';

const standard = {
  order_id: 'parity', product_name: 'product', quantity: 100,
  standard_unit_material_cost: 3000, standard_unit_labor_cost: 1000,
  standard_unit_overhead_cost: 500, standard_hours_per_unit: 0.04,
  standard_labor_rate: 25000,
};
export const samples = [
  { material: 350000, hours: 4, rate: 25000, overhead: 50000,
    expected: ['450000', '500000', '50000', '50000', '0', '0', '0', '재료 가격'] },
  { material: 300000, hours: 6, rate: 25000, overhead: 50000,
    expected: ['450000', '500000', '50000', '0', '0', '50000', '0', '노무 능률'] },
  { material: 300000, hours: 4, rate: 30000, overhead: 40000,
    expected: ['450000', '460000', '10000', '0', '20000', '0', '-10000', '노무 임률'] },
];
const fields = ['standard_total_cost', 'actual_total_cost', 'total_variance',
  'material_price_variance', 'labor_rate_variance', 'labor_eff_variance',
  'overhead_variance', 'primary_cause'] as const;

describe('costing parity', () => {
  it('legacy samples: executes three original inputs and freezes outputs', () => {
    for (const s of samples) {
      const result = calculateOrderVariance(standard, {
        actual_material_cost: s.material, actual_hours: s.hours,
        actual_labor_rate: s.rate, actual_overhead_cost: s.overhead,
      });
      const values = fields.map((field) => String(result[field]));
      expect(values).toEqual(s.expected);
      console.info('legacy costing sample', JSON.stringify({ input: s, output: values }));
    }
  });

  it.each(samples)('bigint port preserves legacy results: $expected', async (s) => {
    const { calculateVariance } = await import('../calcVariance');
    const result = calculateVariance({
      quantity: '100', material: '3000', labor: '1000', overhead: '500',
      minutes: '2.4', rate: '25000',
    }, {
      material: BigInt(s.material), minutes: String(s.hours * 60),
      rate: String(s.rate), overhead: BigInt(s.overhead),
    });
    expect(fields.map((field) => String(result[field]))).toEqual(s.expected);
  });
});
