import { describe, expect, it } from 'vitest';
import {
  calculateInboundMovingAverage,
  calculateOutboundValuation,
} from '@/lib/inventory/movingAverageValuationEngine';

export const legacyCases = [
  { current: 10, cost: 100, received: 10, price: 200, qty: 20, average: 150, value: 3000 },
  { current: 0, cost: 0, received: 2, price: 100.5, qty: 2, average: 100.5, value: 201 },
  { current: 2, cost: 1, received: 2, price: 2, qty: 4, average: 1.5, value: 6 },
];

describe('legacy moving average: execute the original pure functions', () => {
  it.each(legacyCases)('inbound and outbound at $average', (sample) => {
    const received = calculateInboundMovingAverage({
      item_id: 'parity', current_quantity: sample.current,
      current_moving_average_cost: sample.cost,
      inbound_quantity: sample.received, inbound_unit_cost: sample.price,
    });
    expect(received).toMatchObject({
      current_quantity: sample.qty, moving_average_cost: sample.average,
      total_valuation_amount: sample.value,
    });
    const issued = calculateOutboundValuation({
      item_id: 'parity', current_quantity: sample.qty,
      current_moving_average_cost: sample.average, outbound_quantity: 1,
    });
    expect(issued.cogs_amount).toBe(Math.round(sample.average));
    expect(issued.remaining_quantity).toBe(sample.qty - 1);
    console.info('LEGACY_PARITY', JSON.stringify({ sample, received, issued }));
  });
});
