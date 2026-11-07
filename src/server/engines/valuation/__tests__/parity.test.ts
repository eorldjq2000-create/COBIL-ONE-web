import { describe, expect, it } from 'vitest';
import { inbound, outbound } from '../calc';

const cases = [
  { quantity: '10', value: '1000', received: '10', amount: '2000', qty: '20.000000', cost: '150.0000', total: '3000', cogs: '150' },
  { quantity: '0', value: '0', received: '2', amount: '201', qty: '2.000000', cost: '100.5000', total: '201', cogs: '101' },
  { quantity: '2', value: '2', received: '2', amount: '4', qty: '4.000000', cost: '1.5000', total: '6', cogs: '2' },
];

describe('PGR5 valuation parity: recorded executions of the legacy module', () => {
  it.each(cases)('inbound and outbound at $cost', (sample) => {
    const state = inbound({ quantity: sample.quantity, valueKrw: BigInt(sample.value), averageCost: '0' },
      sample.received, BigInt(sample.amount));
    expect(state).toEqual({ quantity: sample.qty, valueKrw: BigInt(sample.total), averageCost: sample.cost });
    const issued = outbound(state, '1');
    expect(issued.costKrw).toBe(BigInt(sample.cogs));
    expect(issued.state.quantity).toBe(`${BigInt(sample.qty.split('.')[0]) - BigInt(1)}.000000`);
  });
});
