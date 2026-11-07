import { describe, expect, it } from 'vitest';
import { calculateInboundMovingAverage, calculateOutboundValuation } from '@/lib/inventory/movingAverageValuationEngine';
import { inbound, outbound } from '../calc';

const cases = [
  { current: 10, cost: 100, received: 10, price: 200, issued: 1, value: '1000', amount: '2000' },
  { current: 2, cost: 100.5, received: 2, price: 100.5, issued: 2, value: '201', amount: '201' },
  { current: 2, cost: 1, received: 2, price: 2, issued: 2, value: '2', amount: '4' },
];

describe('PGR5 complete monetary parity with actual legacy executions', () => {
  it.each(cases)('preserves all inbound and outbound values at $price', sample => {
    const oldIn = calculateInboundMovingAverage({ item_id: 'parity', current_quantity: sample.current,
      current_moving_average_cost: sample.cost, inbound_quantity: sample.received, inbound_unit_cost: sample.price });
    const oldOut = calculateOutboundValuation({ item_id: 'parity', current_quantity: oldIn.current_quantity,
      current_moving_average_cost: oldIn.moving_average_cost, outbound_quantity: sample.issued });
    const state = inbound({ quantity: String(sample.current), valueKrw: BigInt(sample.value), averageCost: String(sample.cost) },
      String(sample.received), BigInt(sample.amount));
    const issue = outbound(state, String(sample.issued));
    expect(state.quantity).toBe(oldIn.current_quantity.toFixed(6));
    expect(state.averageCost).toBe(oldIn.moving_average_cost.toFixed(4));
    expect(state.valueKrw.toString()).toBe(String(oldIn.total_valuation_amount));
    expect(issue.state.quantity).toBe(oldOut.remaining_quantity.toFixed(6));
    expect(issue.costKrw.toString()).toBe(String(oldOut.cogs_amount));
    expect(issue.state.valueKrw.toString()).toBe(String(oldOut.remaining_valuation_amount));
    expect(state.averageCost).toBe(oldOut.applied_unit_cost.toFixed(4));
    console.info('FULL_LEGACY_PARITY', JSON.stringify({ sample, oldIn, oldOut, state,
      issue }, (_key, value) => typeof value === 'bigint' ? value.toString() : value));
  });
});
