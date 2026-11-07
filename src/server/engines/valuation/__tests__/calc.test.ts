import { describe, expect, it } from 'vitest';
import { inbound, outbound, MAX_KRW } from '../calc';

const empty = { quantity: '0', valueKrw: BigInt(0), averageCost: '0' };

describe('PGR5 fixed point valuation boundaries', () => {
  it('preserves every won, including the final fractional issue', () => {
    const received = inbound(empty, '3', BigInt(100));
    expect(received.averageCost).toBe('33.3333');
    const first = outbound(received, '1');
    const last = outbound(first.state, '2');
    expect(first.costKrw).toBe(BigInt(33));
    expect(last.costKrw).toBe(BigInt(67));
    expect(last.state).toEqual({ quantity: '0.000000', valueKrw: BigInt(0), averageCost: '0.0000' });
  });
  it.each([['ROUND', '1'], ['FLOOR', '0'], ['CEIL', '1']] as const)('%s rounds half a won', (mode, cost) => {
    const result = outbound(inbound(empty, '2', BigInt(1), mode), '1', mode);
    expect(result.costKrw).toBe(BigInt(cost));
    expect(result.state.valueKrw + result.costKrw).toBe(BigInt(1));
  });
  it('supports fractional quantities and the maximum bigint without Number', () => {
    const state = inbound(empty, '99999999999999.999999', MAX_KRW);
    expect(state.valueKrw).toBe(MAX_KRW);
    expect(outbound(state, state.quantity).costKrw).toBe(MAX_KRW);
    expect(inbound(empty, '0.000001', BigInt(1)).averageCost).toBe('1000000.0000');
  });
  it.each(['0', '-1', '', ' ', 'NaN', '1e3', '1.0000001', '100000000000000'])('rejects invalid receipt quantity %j', (quantity) => {
    expect(() => inbound(empty, quantity, BigInt(1))).toThrow();
  });
  it('rejects negative amounts, overflow, insufficient inventory and an invalid rounding policy', () => {
    expect(() => inbound(empty, '1', -BigInt(1))).toThrow();
    expect(() => inbound(empty, '1', MAX_KRW + BigInt(1))).toThrow();
    expect(() => outbound(empty, '1')).toThrow();
    expect(() => inbound(empty, '1', BigInt(1), 'BAD' as 'ROUND')).toThrow();
    expect(() => inbound(empty, '0.000001', MAX_KRW)).toThrow();
  });
});
